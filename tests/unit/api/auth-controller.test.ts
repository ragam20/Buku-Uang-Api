import assert from "node:assert/strict";
import { test } from "node:test";
import { env } from "../../../src/config/env.js";
import { AuthController } from "../../../src/controllers/auth.controller.js";
import { HttpException } from "../../../src/exceptions/http.execption.js";
import { now, profile, stub } from "../helpers.js";
import { http, successData } from "./http.js";

const origin = "https://app.example.test";
const session = { refreshToken: "refresh", accessToken: "access", expiresAt: now };
const cookie = { httpOnly: true, secure: false, sameSite: "lax", path: "/api/auth" };
const signIn = new AuthController(stub({
  loginByEmail: async () => session, loginByUsername: async () => session,
  loginByGoogle: async () => session, register: async () => ({ ...session, user: profile }),
}));

for (const method of ["register", "loginByUsername", "loginByEmail", "loginByGoogle"] as const) {
  test(`${method} rejects missing and untrusted origins before setting a cookie`, async () => {
    for (const value of [undefined, "https://other.example.test.attacker.test"]) {
      const { req, res, next, forwarded, cookies } = http({ headers: { origin: value } });
      await signIn[method](req, res, next);
      assert.ok(forwarded[0] instanceof HttpException);
      assert.equal(forwarded[0].status, 403);
      assert.equal(cookies.length, 0);
    }
  });
}

for (const [method, identifier] of [["loginByEmail", "ayu@example.test"], ["loginByUsername", "ayu01"]] as const) {
  test(`${method} sends only the access token in the body and an HTTP-only refresh cookie`, async () => {
    const { req, res, next, bodies, cookies } = http({
      headers: { origin }, body: { identifier, password: "test-password" },
    });
    await signIn[method](req, res, next);
    assert.deepEqual(successData(bodies), { accessToken: "access" });
    assert.deepEqual(cookies, [{ name: "refresh_token", value: "refresh", options: { ...cookie, expires: now } }]);
  });
}

test("registration returns a created profile with serialized dates and no session internals", async () => {
  const { req, res, next, bodies, cookies } = http({
    headers: { origin }, body: { firstName: "Ayu", username: "ayu01", password: "test123", confirmPassword: "test123" },
  });
  await signIn.register(req, res, next);
  assert.equal(res.statusCode, 201);
  assert.deepEqual(successData(bodies), {
    accessToken: "access",
    user: {
      id: "user", username: "ayu01", firstName: "Ayu", lastName: null, email: null, emailVerifiedAt: null,
      imgUrl: null, onboardingAt: null, createdAt: now.toISOString(), updatedAt: now.toISOString(),
    },
  });
  assert.equal(cookies[0]?.value, session.refreshToken);
});

test("Google sign-in requires the AJAX header and passes the allowed frontend origin", async () => {
  const allowed = "https://other.example.test";
  const { req, res, next, forwarded, cookies, bodies } = http({ headers: { origin: allowed }, body: { code: " abc " } });
  const controller = new AuthController(stub({
    loginByGoogle: async (input, origin) => {
      assert.deepEqual([input, origin], [{ code: "abc" }, allowed]);
      return session;
    },
  }));
  await controller.loginByGoogle(req, res, next);
  assert.ok(forwarded[0] instanceof HttpException);
  assert.equal(forwarded[0].status, 403);
  assert.equal(cookies.length, 0);

  req.headers["x-requested-with"] = "XMLHttpRequest";
  await controller.loginByGoogle(req, res, next);
  assert.deepEqual(successData(bodies), { accessToken: "access" });
  assert.equal(cookies[0]?.value, "refresh");
});

for (const method of ["refreshToken", "revokeSession"] as const) {
  test(`${method} requires an allowed origin and a nonempty string cookie`, async () => {
    const controller = new AuthController(stub());
    const { req, res } = http({ headers: { origin: "https://untrusted.test" }, cookies: { refresh_token: "refresh" } });
    await assert.rejects(controller[method](req, res), { status: 403 });
    req.headers.origin = origin;
    for (const token of [undefined, "", 123]) {
      req.cookies = { refresh_token: token };
      await assert.rejects(controller[method](req, res), { status: 401 });
    }
  });
}

for (const mode of ["dev", "production"] as const) {
  test(`refresh and logout use matching cookie scope and flags in ${mode}`, async t => {
    const previous = env.APP_ENV;
    t.after(() => { env.APP_ENV = previous; });
    env.APP_ENV = mode;
    const controller = new AuthController(stub({
      refreshToken: async value => { assert.equal(value, "old"); return session; },
      revokeToken: async value => { assert.equal(value, "refresh"); },
    }));
    const options = mode === "dev" ? cookie : { ...cookie, secure: true, sameSite: "none" };
    const refresh = http({ headers: { origin }, cookies: { refresh_token: "old" } });
    await controller.refreshToken(refresh.req, refresh.res);
    assert.deepEqual(successData(refresh.bodies), { accessToken: "access" });
    assert.deepEqual(refresh.cookies, [{ name: "refresh_token", value: "refresh", options: { ...options, expires: now } }]);

    const logout = http({ headers: { origin }, cookies: { refresh_token: "refresh" } });
    await controller.revokeSession(logout.req, logout.res);
    assert.equal(successData(logout.bodies), true);
    assert.deepEqual(logout.cleared, [{ name: "refresh_token", options }]);
  });
}

test("OTP endpoints return a challenge and verification status without issuing a login cookie", async () => {
  const challenge = { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", email: "ayu@example.test", expiresAt: 1000 };
  const controller = new AuthController(stub({
    requestOtp: async () => challenge, verifyOtp: async () => ({ status: "verified" }),
  }));
  const request = http({ body: { email: challenge.email } });
  await controller.requestOtp(request.req, request.res, request.next);
  assert.equal(request.res.statusCode, 201);
  assert.deepEqual(successData(request.bodies), challenge);
  assert.deepEqual(request.cookies, []);
  const verify = http({ body: { ...challenge, code: "000001" } });
  await controller.verifyOtp(verify.req, verify.res, verify.next);
  assert.deepEqual(successData(verify.bodies), { status: "verified" });
  assert.deepEqual(verify.cookies, []);
});
