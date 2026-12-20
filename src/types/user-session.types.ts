import { userSesssion } from "../db/schema/user_sessions.js";

export type NewTokenSession = typeof userSesssion.$inferInsert;
export type TokenSession = typeof userSesssion.$inferSelect;

export type RefreshTokenResult = Pick<TokenSession, "expiresAt"> & {
  accessToken: string;
  refreshToken: string;
}
