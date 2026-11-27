const test = require("node:test");
const assert = require("node:assert/strict");
const { sha256Hex, tokenMatches, validateRequest, checkInvite, makeHandler, INVITE_TTL_MS } = require("./passwordInvite");

const TOKEN = "a".repeat(64);
const NOW = 1_800_000_000_000;
const invite = (over = {}) => ({
  email: "New.Person@Example.com ", role: "sales_agent", status: "pending",
  tokenHash: sha256Hex(TOKEN), tokenCreatedAt: NOW - 1000, invitedBy: "lead1", ...over,
});
const allowed = (over = {}) => ({ role: "sales_agent", isActive: true, ...over });

test("tokenMatches only accepts the right token", () => {
  assert.equal(tokenMatches(TOKEN, sha256Hex(TOKEN)), true);
  assert.equal(tokenMatches("b".repeat(64), sha256Hex(TOKEN)), false);
  assert.equal(tokenMatches(TOKEN, undefined), false);
  assert.equal(tokenMatches(TOKEN, "short"), false);
});

test("validateRequest checks shape, name and password", () => {
  assert.equal(validateRequest(null).ok, false);
  assert.equal(validateRequest({ action: "peek", inviteId: "abc", token: "xyz" }).status, 404);
  assert.equal(validateRequest({ action: "peek", inviteId: "a/b", token: TOKEN }).ok, false);
  assert.equal(validateRequest({ action: "peek", inviteId: "abc", token: TOKEN.toUpperCase() }).ok, true);
  assert.equal(validateRequest({ action: "accept", inviteId: "abc", token: TOKEN, name: "A", password: "12345678" }).ok, false);
  assert.equal(validateRequest({ action: "accept", inviteId: "abc", token: TOKEN, name: "Ali", password: "1234567" }).ok, false);
  const ok = validateRequest({ action: "accept", inviteId: "abc", token: TOKEN, name: "  Ali   Hassan ", password: "12345678" });
  assert.equal(ok.ok, true);
  assert.equal(ok.value.name, "Ali Hassan");
});

test("checkInvite accepts a fresh pending invite and normalizes the email", () => {
  const r = checkInvite(invite(), allowed(), TOKEN, NOW);
  assert.deepEqual(r, { ok: true, email: "new.person@example.com", role: "sales_agent" });
});

test("checkInvite rejects used, wrong-token, expired, revoked and role-mismatched invites", () => {
  assert.equal(checkInvite(null, allowed(), TOKEN, NOW).ok, false);
  assert.equal(checkInvite(invite({ status: "used" }), allowed(), TOKEN, NOW).status, 404);
  assert.equal(checkInvite(invite(), allowed(), "b".repeat(64), NOW).status, 404);
  assert.equal(checkInvite(invite({ tokenHash: undefined }), allowed(), TOKEN, NOW).status, 404);
  assert.equal(checkInvite(invite({ tokenCreatedAt: NOW - INVITE_TTL_MS - 1 }), allowed(), TOKEN, NOW).status, 410);
  assert.equal(checkInvite(invite(), null, TOKEN, NOW).status, 403);
  assert.equal(checkInvite(invite(), allowed({ isActive: false }), TOKEN, NOW).status, 403);
  assert.equal(checkInvite(invite(), allowed({ role: "admin" }), TOKEN, NOW).status, 403);
  assert.equal(checkInvite(invite({ role: "owner" }), allowed({ role: "owner" }), TOKEN, NOW).ok, false);
});

// --- handler with in-memory fakes ---
function fakeEnv({ inv = invite({ tokenCreatedAt: Date.now() }), allow = allowed(), existingUser = null, failTx = false } = {}) {
  const store = { "invitations/i1": inv, "allowed_users/new.person@example.com": allow };
  const calls = { created: [], deleted: [] };
  const ref = (path) => ({
    path,
    get: async () => ({ exists: store[path] !== undefined && store[path] !== null, data: () => store[path] }),
  });
  let autoId = 0;
  const db = {
    collection: (c) => ({ doc: (id) => ref(`${c}/${id || `auto${++autoId}`}`) }),
    runTransaction: async (fn) => {
      if (failTx) throw new Error("tx failed");
      const writes = [];
      await fn({
        get: (r) => r.get(),
        set: (r, data) => writes.push([r.path, data]),
        update: (r, data) => writes.push([r.path, { ...store[r.path], ...data }]),
      });
      for (const [p, d] of writes) store[p] = d;
    },
  };
  const admin = {
    auth: () => ({
      getUserByEmail: async () => {
        if (existingUser) return existingUser;
        throw Object.assign(new Error("nf"), { code: "auth/user-not-found" });
      },
      createUser: async (u) => { calls.created.push(u); return { uid: "u-new" }; },
      deleteUser: async (uid) => { calls.deleted.push(uid); },
    }),
    firestore: { FieldValue: { delete: () => "__deleted__" } },
  };
  return { handler: makeHandler({ admin, db }), store, calls };
}
function run(handler, body, method = "POST") {
  return new Promise((resolve) => {
    const res = { code: 200, status(c) { this.code = c; return this; }, json(b) { resolve({ code: this.code, body: b }); return this; } };
    handler({ method, body }, res);
  });
}
const acceptBody = { action: "accept", inviteId: "i1", token: TOKEN, name: "New Person", password: "secret-pass" };

test("peek returns the invited email and role", async () => {
  const { handler } = fakeEnv();
  const r = await run(handler, { action: "peek", inviteId: "i1", token: TOKEN });
  assert.equal(r.code, 200);
  assert.deepEqual(r.body, { email: "new.person@example.com", role: "sales_agent" });
});

test("accept creates a verified account and profile, and burns the invite", async () => {
  const { handler, store, calls } = fakeEnv();
  const r = await run(handler, acceptBody);
  assert.equal(r.code, 200);
  assert.equal(calls.created[0].email, "new.person@example.com");
  assert.equal(calls.created[0].emailVerified, true);
  assert.equal(store["users/u-new"].role, "sales_agent");
  assert.equal(store["users/u-new"].invitedBy, "lead1");
  assert.equal(store["invitations/i1"].status, "used");
  assert.equal(store["invitations/i1"].tokenHash, "__deleted__");
  // second use of the same link fails
  const again = await run(handler, acceptBody);
  assert.equal(again.code, 404);
});

test("accept refuses an email that already has a sign-in account", async () => {
  const { handler, calls } = fakeEnv({ existingUser: { uid: "x" } });
  const r = await run(handler, acceptBody);
  assert.equal(r.code, 409);
  assert.equal(calls.created.length, 0);
});

test("accept rolls back the auth account when the profile write fails", async () => {
  const { handler, calls } = fakeEnv({ failTx: true });
  const r = await run(handler, acceptBody);
  assert.equal(r.code, 500);
  assert.deepEqual(calls.deleted, ["u-new"]);
});

test("only POST is accepted", async () => {
  const { handler } = fakeEnv();
  assert.equal((await run(handler, acceptBody, "GET")).code, 405);
});
