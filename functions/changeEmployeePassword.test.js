const test = require("node:test");
const assert = require("node:assert/strict");
const { makeHandler } = require("./changeEmployeePassword");

const password = " test-only password ";
async function run({
  authorization = "Bearer valid", method = "POST", verified = true,
  caller = { role: "admin", name: "Admin" },
  employee = { role: "sales_agent", name: "Employee", signInMethod: "password" },
  providers = ["password"], disabled = false, email = "employee@example.test",
  body = {}, updateError,
} = {}) {
  const updates = [], logs = [];
  const users = { a: caller, e: employee };
  const db = {
    collection: name => {
      if (name === "users") return { doc: uid => ({ get: async () => ({ data: () => users[uid] }) }) };
      assert.equal(name, "logs");
      return { add: async entry => logs.push(entry) };
    },
  };
  const auth = {
    async verifyIdToken(token, checkRevoked) {
      if (token !== "valid" || !checkRevoked) throw new Error("Unauthorized");
      return { uid: "a", email_verified: verified };
    },
    async getUser(uid) {
      assert.equal(uid, "e");
      return { disabled, email, providerData: providers.map(providerId => ({ providerId })) };
    },
    async updateUser(uid, data) {
      if (updateError) throw updateError;
      updates.push({ uid, data });
    },
  };
  const req = {
    method, get: header => header === "authorization" ? authorization : undefined,
    body: { uid: "e", password, ...body },
  };
  const res = {
    code: 200,
    status(code) { this.code = code; return this; },
    json(data) { this.body = data; },
  };
  await makeHandler({ admin: { auth: () => auth }, db })(req, res);
  return { code: res.code, response: res.body, updates, logs };
}

test("an admin updates only the selected password and the audit contains no credentials", async () => {
  for (const role of ["admin", "administrator"]) {
    const result = await run({ caller: { role }, body: { role: "admin", userId: "fake" } });
    assert.equal(result.code, 200);
    assert.deepEqual(result.updates, [{ uid: "e", data: { password } }]);
    assert.deepEqual(result.response, { ok: true });
    assert.equal(result.logs.length, 1);
    assert.equal(result.logs[0].userId, "a");
    assert.equal(result.logs[0].targetId, "e");
    assert.ok(!JSON.stringify(result.logs).includes(password.trim()));
  }
});

test("older employees can change an existing Auth password without a profile marker", async () => {
  const result = await run({ employee: { role: "sales_agent" }, body: { action: "change" } });
  assert.equal(result.code, 200);
  assert.deepEqual(result.updates, [{ uid: "e", data: { password } }]);
});

test("checking a password account does not change it or log a change, even with a password supplied", async () => {
  for (const value of [undefined, password]) {
    const result = await run({ employee: { role: "sales_agent" }, body: { action: "check", password: value } });
    assert.equal(result.code, 200);
    assert.deepEqual(result.response, { ok: true });
    assert.deepEqual(result.updates, []);
    assert.deepEqual(result.logs, []);
  }
});

test("Google sign-in is explained before asking for a password", async () => {
  const result = await run({ employee: { role: "sales_agent" }, providers: ["google.com"], body: { action: "check", password: undefined } });
  assert.equal(result.code, 409);
  assert.match(result.response.error, /Google/);
  assert.deepEqual(result.updates, []);
});

for (const [label, options, status] of [
  ["GET", { method: "GET" }, 405],
  ["missing token", { authorization: "" }, 401],
  ["revoked token", { authorization: "Bearer revoked" }, 401],
  ["unverified account", { verified: false }, 403],
  ["missing caller", { caller: null }, 403],
  ["inactive admin", { caller: { role: "admin", isDeactivated: true } }, 403],
  ["manager claiming admin", { caller: { role: "manager" }, body: { role: "admin" } }, 403],
  ["self", { body: { uid: "a" } }, 400],
  ["invalid UID", { body: { uid: "e/other/path" } }, 400],
  ["unknown employee", { employee: null }, 403],
  ["admin target", { employee: { role: "admin", signInMethod: "password" } }, 403],
  ["unknown role", { employee: { role: "owner", signInMethod: "password" } }, 403],
  ["inactive employee", { employee: { role: "sales_agent", isDeactivated: true } }, 403],
  ["disabled Auth account", { disabled: true }, 409],
  ["Google account", { providers: ["google.com"] }, 409],
  ["linked Google account", { providers: ["password", "google.com"] }, 409],
  ["no providers", { employee: { role: "sales_agent" }, providers: [] }, 409],
  ["non-admin check", { caller: { role: "manager" }, body: { action: "check" } }, 403],
  ["unknown action", { body: { action: "other" } }, 400],
  ["short password", { body: { password: "1234567" } }, 400],
  ["blank password", { body: { password: "        " } }, 400],
  ["long password", { body: { password: "a".repeat(129) } }, 400],
  ["Auth failure", { updateError: new Error(password) }, 500],
]) {
  test(`rejects ${label} without changing credentials or logging success`, async () => {
    const result = await run(options);
    assert.equal(result.code, status);
    assert.deepEqual(result.updates, []);
    assert.deepEqual(result.logs, []);
    assert.ok(!JSON.stringify(result.response).includes(password.trim()));
  });
}
