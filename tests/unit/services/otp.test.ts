import assert from "node:assert/strict";
import { test } from "node:test";
import type { SendOtpEmailInput } from "../../../src/mail/mail-client.js";
import type { IAuthOtpRepository } from "../../../src/repositories/auth-otp.repository.js";
import { AuthService } from "../../../src/services/auth.service.js";
import type { IMailService } from "../../../src/services/mail.service.js";
import { now, stub } from "../helpers.js";

const email = "ayu@example.test";
const input = { email, id: "challenge", code: "012345" };

function setup() {
  const otp = stub<IAuthOtpRepository>();
  const mail = stub<IMailService>();
  return { otp, mail, service: new AuthService(stub(), otp, stub(), mail, stub()) };
}

test("OTP is a six-digit email code bound to a five-minute challenge, with only a hash stored", async t => {
  t.mock.method(Date, "now", () => now.getTime());
  const { otp, mail, service } = setup();
  const challenges: Parameters<IAuthOtpRepository["createChallenge"]>[0][] = [];
  const messages: SendOtpEmailInput[] = [];
  otp.createChallenge = async challenge => { challenges.push(challenge); return true; };
  mail.sendOtpEmail = async message => { messages.push(message); return { messageId: "sent" }; };
  otp.verifyChallenge = async (_, __, hash) => hash === challenges[0]?.codeHash ? "verified" : "invalid";

  const result = await service.requestOtp({ email });
  const [challenge] = challenges;
  const [message] = messages;
  assert.ok(challenge && message);
  assert.deepEqual(result, { email, id: challenge.id, expiresAt: Date.parse("2024-02-29T18:35:00Z") });
  assert.equal(challenge.expiresAt, result.expiresAt);
  assert.equal(challenge.email, email);
  assert.match(challenge.codeHash, /^[0-9a-f]{64}$/);
  assert.ok(!Object.hasOwn(challenge, "code"));
  assert.match(message.code, /^\d{6}$/);
  assert.equal(message.to, email);
  assert.equal(message.validForMinutes, 5);

  const verification = { id: result.id, email, code: message.code };
  assert.deepEqual(await service.verifyOtp(verification), { status: "verified" });
  await assert.rejects(service.verifyOtp({ ...verification, id: "other" }), { status: 400 });
  await assert.rejects(service.verifyOtp({ ...verification, email: "other@example.test" }), { status: 400 });
});

test("an existing OTP blocks another email until expiry", async () => {
  const { otp, service } = setup();
  otp.createChallenge = async () => false;
  await assert.rejects(service.requestOtp({ email }), { status: 429 });
});

test("challenge storage failures are reported as unavailable without leaking details", async () => {
  const { otp, service } = setup();
  const unavailable = { status: 503, message: "OTP service is unavailable" };
  otp.createChallenge = otp.verifyChallenge = async () => { throw new Error("storage error"); };
  await assert.rejects(service.requestOtp({ email }), unavailable);
  await assert.rejects(service.verifyOtp(input), unavailable);
});

for (const reason of ["expired before delivery", "expired during delivery", "mail failed", "cleanup failed"]) {
  test(`undelivered OTP releases only its own challenge when ${reason}`, async t => {
    const { otp, mail, service } = setup();
    let clock = now.getTime();
    t.mock.method(Date, "now", () => clock);
    let challengeId = "";
    const deletions: string[][] = [];
    const deliveries: string[] = [];
    otp.createChallenge = async challenge => {
      challengeId = challenge.id;
      if (reason === "expired before delivery") clock = challenge.expiresAt;
      return true;
    };
    otp.deleteChallenge = async (address, id) => {
      deletions.push([address, id]);
      if (reason === "cleanup failed") throw new Error("offline");
    };
    mail.sendOtpEmail = async ({ to }) => {
      deliveries.push(to);
      if (reason !== "expired during delivery") throw new Error("delivery failed");
      clock += 300_000;
      return { messageId: "late" };
    };

    await assert.rejects(service.requestOtp({ email }), { status: 503, message: "OTP could not be delivered" });
    assert.deepEqual(deletions, [[email, challengeId]]);
    assert.deepEqual(deliveries, reason === "expired before delivery" ? [] : [email]);
  });
}

for (const [reason, status] of [["invalid", 400], ["unavailable", 410], ["locked", 429]] as const) {
  test(`${reason} OTP challenge produces HTTP ${status}`, async () => {
    const { otp, service } = setup();
    otp.verifyChallenge = async () => reason;
    await assert.rejects(service.verifyOtp(input), { status });
  });
}
