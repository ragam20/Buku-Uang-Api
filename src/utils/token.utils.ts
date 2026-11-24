import { SignJWT, jwtVerify } from 'jose';
import { env } from '../config/env.js';
import type { AccessTokenPayload } from '../types/auth.types.js';
import { randomBytes, createHash } from 'node:crypto';

const secret = new TextEncoder().encode(env.JWT_SECRET);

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

export function generateRefreshToken(): string {
  return randomBytes(32).toString("hex");
}

export function hashRefreshToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}
