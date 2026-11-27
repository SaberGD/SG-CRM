// Email + password sign-in for invited staff who have no Google account.
//
// Flow: a leader adds an invitation in the CRM (pages/InvitesManager.tsx). The page makes a
// random 32-byte token, keeps only its SHA-256 on the invitation (tokenHash) and shows the
// leader a one-time link (#/invite?i=<inviteId>&t=<token>) to send on WhatsApp.
// The invitee opens it, types a name and a password, and this endpoint:
//   - checks the token against tokenHash, the invite is still pending and not expired, and the
//     allowed_users/<email> mirror is still active with the same role;
//   - creates the Firebase Auth account (emailVerified: true, since owning the link proves the
//     leader meant this person) and the users/<uid> profile with the invited role;
//   - marks the invitation used and drops the token hash, so the link works once.
// Self sign-up through the public Auth API never gets a profile: the Firestore rules only let a
// person create their own profile when their email is verified.
const crypto = require("crypto");

const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const ROLES = ["sales_agent", "team_leader", "supervisor", "manager", "admin"];

function sha256Hex(text) {
  return crypto.createHash("sha256").update(String(text), "utf8").digest("hex");
}

function tokenMatches(token, tokenHash) {
  if (typeof tokenHash !== "string" || !/^[a-f0-9]{64}$/.test(tokenHash)) return false;
  const a = Buffer.from(sha256Hex(token), "hex");
  const b = Buffer.from(tokenHash, "hex");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// Returns { ok: true, value } or { ok: false, status, error } (Arabic messages for the page).
function validateRequest(body) {
  const b = body && typeof body === "object" ? body : {};
  const action = b.action === "accept" ? "accept" : b.action === "peek" ? "peek" : null;
  if (!action) return { ok: false, status: 400, error: "طلب غير صحيح." };
  const inviteId = typeof b.inviteId === "string" ? b.inviteId.trim() : "";
  const token = typeof b.token === "string" ? b.token.trim().toLowerCase() : "";
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(inviteId) || !/^[a-f0-9]{64}$/.test(token)) {
    return { ok: false, status: 404, error: "رابط الدعوة غير صحيح أو اتستخدم قبل كده." };
  }
  if (action === "peek") return { ok: true, value: { action, inviteId, token } };

  const name = typeof b.name === "string" ? b.name.replace(/\s+/g, " ").trim() : "";
  const password = typeof b.password === "string" ? b.password : "";
  if (name.length < 2 || name.length > 60) return { ok: false, status: 400, error: "اكتب اسمك (من 2 لـ 60 حرف)." };
  if (password.length < 8 || password.length > 128) {
    return { ok: false, status: 400, error: "الباسوورد لازم يكون 8 حروف على الأقل." };
  }
  return { ok: true, value: { action, inviteId, token, name, password } };
}

// Checks one invitation + its allowed_users mirror. Returns { ok, email, role } or an error.
function checkInvite(invite, allowed, token, now = Date.now()) {
  const bad = { ok: false, status: 404, error: "رابط الدعوة غير صحيح أو اتستخدم قبل كده." };
  if (!invite || invite.status !== "pending" || !tokenMatches(token, invite.tokenHash)) return bad;
  const createdAt = Number(invite.tokenCreatedAt || 0);
  if (!createdAt || now - createdAt > INVITE_TTL_MS) {
    return { ok: false, status: 410, error: "رابط الدعوة انتهت صلاحيته. اطلب من الإدارة رابط جديد." };
  }
  const email = String(invite.email || "").toLowerCase().trim();
  const role = String(invite.role || "");
  if (!email || !ROLES.includes(role)) return bad;
  if (!allowed || allowed.isActive === false || allowed.role !== role) {
    return { ok: false, status: 403, error: "الدعوة دي اتلغت. راجع الإدارة." };
  }
  return { ok: true, email, role };
}

function makeHandler({ admin, db }) {
  return async function acceptPasswordInvite(req, res) {
    if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });
    const parsed = validateRequest(req.body);
    if (!parsed.ok) return res.status(parsed.status).json({ error: parsed.error });
    const { action, inviteId, token } = parsed.value;

    try {
      const inviteRef = db.collection("invitations").doc(inviteId);
      const inviteSnap = await inviteRef.get();
      const invite = inviteSnap.exists ? inviteSnap.data() : null;
      const email = String(invite?.email || "").toLowerCase().trim();
      const allowedSnap = email ? await db.collection("allowed_users").doc(email).get() : null;
      const check = checkInvite(invite, allowedSnap?.exists ? allowedSnap.data() : null, token);
      if (!check.ok) return res.status(check.status).json({ error: check.error });

      if (action === "peek") return res.json({ email: check.email, role: check.role });

      const existing = await admin.auth().getUserByEmail(check.email).catch((e) => {
        if (e?.code === "auth/user-not-found") return null;
        throw e;
      });
      if (existing) {
        return res.status(409).json({
          error: "الإيميل ده عنده حساب بالفعل. ادخل بيه من صفحة الدخول، أو استخدم \"نسيت الباسوورد\".",
        });
      }

      const { name, password } = parsed.value;
      const authUser = await admin.auth().createUser({
        email: check.email, password, displayName: name, emailVerified: true,
      });
      const now = Date.now();
      try {
        await db.runTransaction(async (tx) => {
          const fresh = await tx.get(inviteRef);
          const again = checkInvite(fresh.exists ? fresh.data() : null, allowedSnap.data(), token, now);
          if (!again.ok) throw Object.assign(new Error("invite changed"), { inviteGone: again });
          tx.set(db.collection("users").doc(authUser.uid), {
            name, email: check.email, role: check.role,
            invitedBy: invite.invitedBy || "system", createdAt: now, signInMethod: "password",
          });
          tx.update(inviteRef, {
            status: "used", usedAt: now, usedVia: "password",
            tokenHash: admin.firestore.FieldValue.delete(),
          });
          tx.set(db.collection("logs").doc(), {
            userId: authUser.uid, userName: name,
            action: `إنشاء حساب بإيميل وباسوورد من رابط دعوة برتبة (${check.role})`,
            targetId: authUser.uid, targetName: name, timestamp: now,
          });
        });
      } catch (e) {
        // Never leave a sign-in account without the profile that goes with it.
        await admin.auth().deleteUser(authUser.uid).catch((delErr) =>
          console.error("acceptPasswordInvite rollback failed:", delErr?.message || delErr));
        if (e?.inviteGone) return res.status(e.inviteGone.status).json({ error: e.inviteGone.error });
        throw e;
      }
      return res.json({ ok: true, email: check.email });
    } catch (err) {
      if (err?.code === "auth/invalid-password") {
        return res.status(400).json({ error: "الباسوورد ضعيف. جرّب باسوورد أطول." });
      }
      console.error("acceptPasswordInvite error:", err?.message || err);
      return res.status(500).json({ error: "حصلت مشكلة. جرّب تاني بعد شوية." });
    }
  };
}

module.exports = { INVITE_TTL_MS, sha256Hex, tokenMatches, validateRequest, checkInvite, makeHandler };
