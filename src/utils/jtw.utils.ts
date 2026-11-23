import { createHmac } from 'node:crypto';
import { SignJWT, jwtVerify } from 'jose';
import { env } from '../config/env.js';
import type { AccessTokenPayload } from '../types/auth.types.js';

const secret = new TextEncoder().encode(env.JWT_SECRET);
const registrationEmailAudience = "buku-uang:registration-email:v1";
const registrationEmailKey = createHmac("sha256", secret).update(registrationEmailAudience).digest();

interface TokenInput {
  uid: string;
  email: string | null;
}

export async function signToken(user: TokenInput) {
  return new SignJWT({ email: user.email })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(user.uid)
    .setIssuer(env.JWT_ISS)
    .setIssuedAt()
    .setExpirationTime(env.JWT_EXP)
    .sign(secret)
}

export async function verifyToken(token: string): Promise<AccessTokenPayload> {
  const { payload } = await jwtVerify(token, secret, {
    algorithms: ["HS256"],
    issuer: env.JWT_ISS,
  })

  if (
    typeof payload.sub !== "string" ||
    (payload.email !== null && typeof payload.email !== "string")
  ) {
    throw new Error("Invalid token payload")
  }

  return payload as AccessTokenPayload;
}

export async function signEmailVerificationToken(email: string): Promise<string> {
  const issuedAt = Math.floor(Date.now() / 1000);

  return new SignJWT({ email })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer(env.JWT_ISS)
    .setAudience(registrationEmailAudience)
    .setIssuedAt(issuedAt)
    .setExpirationTime(issuedAt + 15 * 60)
    .sign(registrationEmailKey);
}

export async function verifyEmailVerificationToken(token: string, email: string): Promise<Date> {
  const { payload } = await jwtVerify(token, registrationEmailKey, {
    algorithms: ["HS256"],
    issuer: env.JWT_ISS,
    audience: registrationEmailAudience,
    requiredClaims: ["iat", "exp"],
  });

  if (payload.email !== email || typeof payload.iat !== "number") {
    throw new Error("Invalid email verification token");
  }

  return new Date(payload.iat * 1000);
}
