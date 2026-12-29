import assert from "node:assert/strict";
import { test } from "node:test";
import { compare, hash } from "bcryptjs";
import type { IGoogleAuthService } from "../../../src/google/google-service.js";
import type { IAuthRepository } from "../../../src/repositories/auth.repository.js";
import type { ISessionRepository } from "../../../src/repositories/user_session.repository.js";
import { AuthService } from "../../../src/services/auth.service.js";
import type { TokenSession } from "../../../src/types/user-session.types.js";
import { hashRefreshToken, verifyToken } from "../../../src/utils/token.utils.js";
import { now, profile, stub } from "../helpers.js";

const email = "ayu@example.test";
const password = "test-password";
const user = { ...profile, passwordHash: null };
const session: TokenSession = {
  id: "session", userId: user.id, tokenHash: hashRefreshToken("old-token"), expiresAt: new Date("9999-01-01"),
  revokedAt: null, lastUsedAt: null, createdAt: now, userAgent: null,
};

function setup() {
  const auth = stub<IAuthRepository>();
  const google = stub<IGoogleAuthService>();
  const saved: TokenSession[] = [];
  const sessions = stub<ISessionRepository>({
    create: async ({ userId, tokenHash, expiresAt }) => {
      const row = { ...session, userId, tokenHash, expiresAt };
      saved.push(row);
      return row;
    },
  });
  const service = new AuthService(auth, stub(), sessions, stub(), google);
  return { service, auth, google, saved, sessions };
}

test("registration stores a password hash, creates a seven-day session and returns a safe profile", async t => {
  t.mock.method(Date, "now", () => now.getTime());
  const { service, auth, saved } = setup();
  auth.register = async input => {
    assert.ok(input.id && input.passwordHash);
    assert.ok(await compare(password, input.passwordHash));
    assert.equal(input.username, "ayu01");
    assert.equal(input.firstName, "Ayu");
    return { ...profile, id: input.id, passwordHash: input.passwordHash };
  };
  const result = await service.register({ firstName: "Ayu", username: "ayu01", password, confirmPassword: password });
  assert.deepEqual(result.user, { ...profile, id: result.user.id });
  const payload = await verifyToken(result.accessToken);
  assert.equal(payload.sub, result.user.id);
  assert.equal(payload.email, null);
  assert.equal(result.expiresAt.toISOString(), "2024-03-07T18:30:00.000Z");
  assert.equal(saved[0]?.userId, result.user.id);
  assert.equal(saved[0]?.tokenHash, hashRefreshToken(result.refreshToken));
  assert.notEqual(saved[0]?.tokenHash, result.refreshToken);
});

for (const mode of ["username", "email"] as const) {
  test(`valid ${mode} credentials start a session for the authenticated user`, async () => {
    const { service, auth, saved } = setup();
    const account = { ...profile, email, emailVerifiedAt: now, passwordHash: await hash(password, 4) };
    auth.findByUsername = async name => name === profile.username ? account : undefined;
    auth.findByVerifiedEmail = async value => value === email ? account : undefined;
    const result = mode === "username"
      ? await service.loginByUsername({ identifier: "ayu01", password })
      : await service.loginByEmail({ identifier: email, password });
    const payload = await verifyToken(result.accessToken);
    assert.equal(payload.sub, user.id);
    assert.equal(payload.email, email);
    assert.match(result.refreshToken, /^[0-9a-f]{64}$/);
    assert.equal(saved[0]?.tokenHash, hashRefreshToken(result.refreshToken));
    assert.equal(saved[0]?.userId, user.id);
  });
}

test("wrong passwords, missing accounts and passwordless users share the same failure", async () => {
  const { service, auth, saved } = setup();
  const error = { status: 401, message: "Invalid credentials" };
  auth.findByUsername = async () => ({ ...user, passwordHash: await hash(password, 4) });
  await assert.rejects(service.loginByUsername({ identifier: "ayu01", password: "wrong" }), error);
  auth.findByVerifiedEmail = async () => undefined;
  await assert.rejects(service.loginByEmail({ identifier: email, password }), error);
  auth.findByUsername = async () => user;
  await assert.rejects(service.loginByUsername({ identifier: "ayu01", password }), error);
  assert.deepEqual(saved, []);
});

const identity = {
  googleId: "google", email, firstName: "  Ayu ", lastName: " Sari ", imgUrl: null, isEmailAuthoritative: true,
};

test("Google login passes the frontend origin and stores a verified email only for authoritative identities", async () => {
  const { service, auth, google, saved } = setup();
  google.verifyCode = async (code, origin) => {
    assert.deepEqual([code, origin], ["code", "https://app.example.test"]);
    return identity;
  };
  auth.findOrCreateGoogleUser = async (googleId, address, input) => {
    assert.deepEqual([googleId, address], ["google", email]);
    assert.equal(input.firstName, "Ayu");
    assert.equal(input.lastName, "Sari");
    assert.equal(input.email, email);
    assert.ok(input.emailVerifiedAt instanceof Date);
    return { ...user, email };
  };
  const result = await service.loginByGoogle({ code: "code" }, "https://app.example.test");
  assert.equal((await verifyToken(result.accessToken)).email, email);
  assert.equal(saved[0]?.userId, user.id);
});

test("Google profile fallback and Unicode name limits apply without trusting third-party email", async () => {
  const { service, auth, google } = setup();
  google.verifyCode = async () => ({ ...identity, firstName: " ", lastName: "𠮷".repeat(41), isEmailAuthoritative: false });
  auth.findOrCreateGoogleUser = async (_, address, input) => {
    assert.equal(address, email);
    assert.deepEqual(input, {
      firstName: "Google User", lastName: "𠮷".repeat(40), imgUrl: null, email: null, emailVerifiedAt: null,
    });
    return user;
  };
  await service.loginByGoogle({ code: "code" }, "https://app.example.test");
});

test("Google account conflicts do not create a session", async () => {
  const { service, auth, google, saved } = setup();
  google.verifyCode = async () => ({ ...identity, firstName: null, lastName: null });
  auth.findOrCreateGoogleUser = async (_, __, input) => {
    assert.equal(input.firstName, "Google User");
    assert.equal(input.lastName, null);
    return undefined;
  };
  await assert.rejects(service.loginByGoogle({ code: "code" }, "https://app.example.test"), { status: 409 });
  assert.deepEqual(saved, []);
});

test("refresh replaces the stored hash, extends expiry and rejects reuse of the old token", async t => {
  const start = Date.now();
  t.mock.method(Date, "now", () => start);
  const { service, auth, sessions } = setup();
  let active = { ...session, expiresAt: new Date(start + 60_000) };
  sessions.findByTokenHash = async hash => hash === active.tokenHash ? active : undefined;
  auth.findUserByUserId = async id => id === user.id ? user : undefined;
  sessions.rotate = async (oldHash, tokenHash, expiresAt) => {
    assert.equal(oldHash, active.tokenHash);
    active = { ...active, tokenHash, expiresAt };
    return active;
  };
  const result = await service.refreshToken("old-token");
  assert.equal(active.tokenHash, hashRefreshToken(result.refreshToken));
  assert.notEqual(active.tokenHash, session.tokenHash);
  assert.equal((await verifyToken(result.accessToken)).sub, user.id);
  assert.equal(result.expiresAt.getTime() - start, 604_800_000);
  await assert.rejects(service.refreshToken("old-token"), { status: 401 });
});

for (const [reason, row] of [
  ["unknown", undefined],
  ["revoked", { ...session, revokedAt: now }],
  ["expired", { ...session, expiresAt: new Date(0) }],
] as const) {
  test(`${reason} sessions cannot refresh`, async () => {
    const { service, sessions } = setup();
    sessions.findByTokenHash = async () => row;
    await assert.rejects(service.refreshToken("old-token"), { status: 401 });
  });
}

test("a deleted user or lost rotation race invalidates a refresh", async () => {
  const { service, sessions, auth } = setup();
  sessions.findByTokenHash = async () => session;
  auth.findUserByUserId = async () => undefined;
  await assert.rejects(service.refreshToken("old-token"), { status: 401 });

  auth.findUserByUserId = async () => user;
  sessions.rotate = async () => undefined;
  await assert.rejects(service.refreshToken("old-token"), { status: 401 });
});

test("logout revokes the hashed refresh token", async () => {
  const { service, sessions } = setup();
  const revoked: string[] = [];
  sessions.revoke = async tokenHash => { revoked.push(tokenHash); return true; };
  await service.revokeToken("old-token");
  assert.deepEqual(revoked, [session.tokenHash]);
});
