import type { JWTPayload } from "jose";
import type { User } from "./user.types.js";

export interface AccessTokenPayload extends JWTPayload {
  sub: string;
  email: string | null;
}

export type LoginResult = {
  refreshToken: string;
  accessToken: string;
  expiresAt: Date;
}

export type RegisterResult = LoginResult & {
  user: Omit<User, "passwordHash">;
}
