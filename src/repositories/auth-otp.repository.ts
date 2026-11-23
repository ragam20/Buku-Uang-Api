/**
 * An OTP challenge binds the code to the email address it was issued for and
 * tracks failed attempts until it expires. The Lua script verifies the code
 * and updates the challenge atomically, so concurrent requests cannot accept
 * the same code twice or lose failed attempt counts.
 *
 * @see https://cheatsheetseries.owasp.org/cheatsheets/Multifactor_Authentication_Cheat_Sheet.html#one-time-password-otp-handling-and-storage
 * @see https://redis.io/docs/latest/develop/programmability/eval-intro/
 */
import { createHash } from "node:crypto";
import type { RedisClient } from "../redis/redis-client.js";

type OtpChallenge = {
  id: string;
  email: string;
  codeHash: string;
  expiresAt: number;
};
type OtpVerification = "verified" | "invalid" | "unavailable" | "locked";

const verifyChallengeScript = `
local value = redis.call("GET", KEYS[1])
if not value then return "unavailable" end

local challenge = cjson.decode(value)
if challenge.id ~= ARGV[1] or challenge.state == "consumed" then
  return "unavailable"
end
if challenge.state == "locked" then return "locked" end

-- Compare the fixed-length HMACs without stopping at the first difference.
local difference = 0
for i = 1, #challenge.codeHash do
  difference = bit.bor(difference, bit.bxor(challenge.codeHash:byte(i), ARGV[2]:byte(i)))
end

if difference == 0 then
  redis.call("SET", KEYS[1], cjson.encode({id = challenge.id, state = "consumed"}), "KEEPTTL")
  return "verified"
end

challenge.attempts = challenge.attempts + 1
if challenge.attempts >= 5 then
  redis.call("SET", KEYS[1], cjson.encode({id = challenge.id, state = "locked"}), "KEEPTTL")
  return "locked"
end

redis.call("SET", KEYS[1], cjson.encode(challenge), "KEEPTTL")
return "invalid"
`;

const deleteChallengeScript = `
local value = redis.call("GET", KEYS[1])
if value and cjson.decode(value).id == ARGV[1] then
  return redis.call("DEL", KEYS[1])
end
return 0
`;

export interface IAuthOtpRepository {
  createChallenge: (challenge: OtpChallenge) => Promise<boolean>;
  deleteChallenge: (email: string, id: string) => Promise<void>;
  verifyChallenge: (email: string, id: string, codeHash: string) => Promise<OtpVerification>;
}

export class AuthOtpRepository implements IAuthOtpRepository {
  constructor(private readonly redis: RedisClient) { }

  public async createChallenge({ email, id, codeHash, expiresAt }: OtpChallenge): Promise<boolean> {
    return this.redis.setIfAbsent(challengeKey(email), { id, codeHash, attempts: 0 }, expiresAt);
  }

  public async deleteChallenge(email: string, id: string): Promise<void> {
    await this.redis.executeScript(deleteChallengeScript, challengeKey(email), [id]);
  }

  public async verifyChallenge(email: string, id: string, codeHash: string): Promise<OtpVerification> {
    const result = await this.redis.executeScript(verifyChallengeScript, challengeKey(email), [id, codeHash]);
    switch (result) {
      case "verified":
      case "invalid":
      case "unavailable":
      case "locked":
        return result;
      default:
        throw new Error("Unexpected OTP verification result");
    }
  }
}

function challengeKey(email: string): string {
  const emailHash = createHash("sha256").update(email).digest("hex");
  return `auth:otp:verify-email:${emailHash}`;
}
