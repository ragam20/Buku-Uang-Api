import type { UserResponse } from "./user.response.js";

export type AuthResponse = {
  user: UserResponse;
  accessToken: string;
};

export type RegisterResponse = AuthResponse;

export type OtpChallengeResponse = {
  id: string;
  email: string;
  expiresAt: number;
};

export type VerifyOtpResponse = {
  status: "verified";
};

export type RefreshTokenResponse = {
  accessToken: string;
}
