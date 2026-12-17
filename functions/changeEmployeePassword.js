const ADMIN_ROLES = ["admin", "administrator"];
const EMPLOYEE_ROLES = ["sales_agent", "sales", "team_leader", "leader", "supervisor", "manager"];
const OWNER_EMAIL = "saber.gd.fl@gmail.com";

function makeHandler({ admin, db }) {
  return async function changeEmployeePassword(req, res) {
    if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });
    const bearer = /^Bearer (\S+)$/i.exec(req.get("authorization") || "");
    const unauthorized = () => res.status(401).json({ error: "سجّل الدخول تاني وحاول مرة أخرى." });
    if (!bearer) return unauthorized();

    const auth = admin.auth();
    let actor;
    try {
      // Check disabled accounts and revoked sessions too. No automation-key access.
      actor = await auth.verifyIdToken(bearer[1], true);
    } catch {
      return unauthorized();
    }

    const { uid, password, action = "change" } = req.body || {};
    try {
      const users = db.collection("users");
      const caller = (await users.doc(actor.uid).get()).data();
      if (!caller || caller.isDeactivated || !ADMIN_ROLES.includes(caller.role) || !actor.email_verified) {
        return res.status(403).json({ error: "تغيير الباسورد متاح للأدمن النشط فقط." });
      }
      if (typeof uid !== "string" || !/^[a-zA-Z0-9_-]{1,128}$/.test(uid) || uid === actor.uid) {
        return res.status(400).json({ error: "اختار حساب موظف آخر." });
      }
      if (action !== "check" && action !== "change") {
        return res.status(400).json({ error: "طلب غير صحيح." });
      }
      if (action === "change" && (typeof password !== "string" || !password.trim() || password.length < 8 || password.length > 128)) {
        return res.status(400).json({ error: "الباسورد لازم يكون من 8 لـ 128 حرف." });
      }

      const employee = (await users.doc(uid).get()).data();
      if (!employee || employee.isDeactivated || !EMPLOYEE_ROLES.includes(employee.role)) {
        return res.status(403).json({ error: "اختار موظف نشط من غير صلاحية أدمن." });
      }
      // Older profiles lack signInMethod. Check Auth on both preview and save.
      const account = await auth.getUser(uid);
      if (account.disabled || account.email?.toLowerCase() === OWNER_EMAIL) {
        return res.status(409).json({ error: "الحساب ده غير متاح لتغيير الباسورد من هنا." });
      }
      if (account.providerData.some(p => p.providerId === "google.com")) {
        return res.status(409).json({ error: "الحساب ده مرتبط بـ Google. الموظف يقدر يغيّر باسورد Google من إعدادات حسابه في Google." });
      }
      if (account.providerData.length !== 1 || account.providerData[0].providerId !== "password") {
        return res.status(409).json({ error: "تغيير الباسورد متاح فقط لحسابات الإيميل والباسورد." });
      }
      if (action === "check") return res.json({ ok: true });

      // Firebase invalidates refresh tokens on a password change.
      await auth.updateUser(uid, { password });
      // A logging failure must not make the admin retry a successful password change.
      try {
        await db.collection("logs").add({
          userId: actor.uid, userName: caller.name || "الأدمن",
          action: "تغيير باسورد موظف", targetId: uid, targetName: employee.name || uid,
          timestamp: Date.now(),
        });
      } catch {
        console.error("Password changed but CRM audit write failed", { actorUid: actor.uid, targetUid: uid });
      }
      return res.json({ ok: true });
    } catch (err) {
      if (err?.code === "auth/user-not-found") {
        return res.status(404).json({ error: "حساب الدخول غير موجود." });
      }
      if (["auth/invalid-password", "auth/password-does-not-meet-requirements"].includes(err?.code)) {
        return res.status(400).json({ error: "جرّب باسورد أقوى." });
      }
      // Never log the request body, token or raw Auth errors.
      return res.status(500).json({ error: "تعذّر تغيير الباسورد. جرّب تاني بعد شوية." });
    }
  };
}

module.exports = { makeHandler };
