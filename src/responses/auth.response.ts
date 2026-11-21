import type { UserResponse } from "./user.response.js";

export type RegisterResponse = {
  user: UserResponse;
  accessToken: string;
};
