import assert from "node:assert/strict";
import { test } from "node:test";
import { SignJWT } from "jose";
import { env } from "../../../src/config/env.js";
import { authenticate } from "../../../src/middlewares/auth.middleware.js";
import { signToken } from "../../../src/utils/token.utils.js";
import { http } from "./http.js";

test("authenticated requests expose the signed user ID and continue once", async () => {
  const token = await signToken({ uid: "user", email: null });
  const { req, res, next, forwarded, bodies } = http({ headers: { authorization: "Bearer " + token } });
  await authenticate(req, res, next);
  assert.equal(res.locals.userId, "user");
  assert.deepEqual(forwarded, [undefined]);
  assert.deepEqual(bodies, []);
});

async function assertUnauthorized(authorization?: string) {
  const { req, res, next, forwarded, bodies } = http({ headers: { authorization } });
  await authenticate(req, res, next);
  assert.equal(res.statusCode, 401);
  assert.deepEqual(bodies, [{}]);
  assert.deepEqual(forwarded, []);
  assert.equal(res.locals.userId, undefined);
}

test("missing and invalid access tokens stop the request with a single 401", async () => {
  await assertUnauthorized();
  await assertUnauthorized("Bearer");
  await assertUnauthorized("Bearer invalid");
});

for (const [reason, claims] of [
  ["expiration", { sub: "user", exp: 1 }],
  ["wrong issuer", { sub: "user", iss: "other" }],
  ["non-string email", { sub: "user", email: 42 }],
  ["missing subject", {}],
] as const) {
  test(`signed access tokens are rejected for ${reason}`, async () => {
    const token = await new SignJWT({ iss: env.JWT_ISS, email: null, ...claims })
      .setProtectedHeader({ alg: "HS256" })
      .sign(new TextEncoder().encode(env.JWT_SECRET));
    await assertUnauthorized("Bearer " + token);
  });
}

test("a signed token with an empty subject is rejected once with HTTP 401", async () => {
  const token = await signToken({ uid: "", email: null });
  await assertUnauthorized("Bearer " + token);
});
