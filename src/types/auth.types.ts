import type { JWTPayload } from "jose";
import type { User } from "./user.types.js";

export interface AccessTokenPayload extends JWTPayload {
  sub: string;
  email: string | null;
}

export type LoginResult = {
  user: Omit<User, "passwordHash">;
  refreshToken: string;
  accessToken: string;
  expiresAt: Date;
}
