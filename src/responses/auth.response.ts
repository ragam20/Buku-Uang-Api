import type { UserResponse } from "./user.response.js";

export type AuthResponse = {
  user: UserResponse;
  accessToken: string;
};

export type RegisterResponse = AuthResponse;
