import assert from "node:assert/strict";
import { test } from "node:test";
import { LoginTicket, type TokenPayload } from "google-auth-library";
import type { GoogleOAuth2Client } from "../../../src/google/google-client.js";
import { GoogleAuthService } from "../../../src/google/google-service.js";
import { stub } from "../helpers.js";

const origin = "https://app.example.test";
const token = { tokens: { id_token: "id-token" }, res: null };
const payload = { sub: "google-id", email: "  Ayu@GMAIL.COM ", email_verified: true, name: "Ayu" };

function googleWithPayload(claims: Partial<TokenPayload>) {
  return new GoogleAuthService(stub({
    getToken: async options => {
      assert.deepEqual(options, { code: "code", redirect_uri: origin });
      return token;
    },
    verifyIdToken: async options => {
      assert.deepEqual(options, { idToken: "id-token", audience: "client" });
      return new LoginTicket("", stub<TokenPayload>(claims));
    },
  }), "client", "secret");
}

test("Google identity normalizes a verified Gmail address and falls back to the display name", async () => {
  const result = await googleWithPayload(payload).verifyCode("code", origin);
  assert.deepEqual(result, {
    googleId: "google-id", email: "ayu@gmail.com", firstName: "Ayu", lastName: null, imgUrl: null, isEmailAuthoritative: true,
  });
});

test("a verified Google identity can omit optional profile details", async () => {
  const service = googleWithPayload({ sub: "subject", email: "a@gmail.com", email_verified: true });
  assert.deepEqual(await service.verifyCode("code", origin), {
    googleId: "subject", email: "a@gmail.com", firstName: null, lastName: null, imgUrl: null, isEmailAuthoritative: true,
  });
});

test("Google is authoritative for hosted workspaces but not other third-party addresses", async () => {
  const claims = {
    ...payload, email: "ayu@example.test", given_name: "A", family_name: "Sari", picture: "https://example.test/ayu",
  };
  const external = await googleWithPayload(claims).verifyCode("code", origin);
  assert.equal(external.isEmailAuthoritative, false);
  const workspace = await googleWithPayload({ ...claims, hd: "example.test" }).verifyCode("code", origin);
  assert.deepEqual(workspace, {
    googleId: "google-id", email: claims.email, firstName: "A", lastName: "Sari", imgUrl: claims.picture, isEmailAuthoritative: true,
  });
});

for (const [reason, fields] of [
  ["missing subject", { sub: "" }], ["blank email", { email: " " }],
  ["oversized email", { email: "x".repeat(256) }], ["unverified email", { email_verified: false }],
] as const) {
  test(`Google rejects an identity with ${reason}`, async () => {
    const service = googleWithPayload({ ...payload, ...fields });
    await assert.rejects(service.verifyCode("code", origin), { status: 401, message: "Invalid Google identity" });
  });
}

test("Google distinguishes missing configuration, invalid grants and provider outages", async () => {
  const client = stub<GoogleOAuth2Client>();
  await assert.rejects(new GoogleAuthService(client, "", "").verifyCode("code", origin), { status: 503 });
  const service = new GoogleAuthService(client, "client", "secret");
  client.getToken = async () => { throw Object.assign(new Error(), { response: { data: { error: "invalid_grant" } } }); };
  await assert.rejects(service.verifyCode("code", origin), { status: 401 });
  client.getToken = async () => { throw new Error("unavailable"); };
  await assert.rejects(service.verifyCode("code", origin), { status: 503 });
});

test("Google rejects a missing or invalid ID token", async () => {
  const client = stub<GoogleOAuth2Client>({ getToken: async () => ({ tokens: {}, res: null }) });
  const service = new GoogleAuthService(client, "client", "secret");
  await assert.rejects(service.verifyCode("code", origin), { status: 502 });
  client.getToken = async () => token;
  client.verifyIdToken = async () => { throw new Error("invalid"); };
  await assert.rejects(service.verifyCode("code", origin), { status: 401, message: /ID token/ });
});
