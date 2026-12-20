export type UserResponse = {
  id: string;
  firstName: string;
  lastName: string | null;
  username: string | null;
  email: string | null;
  imgUrl: string | null;
  emailVerifiedAt: string | null;
  onboardingAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type UpdateProfileResponse = Pick<UserResponse, "firstName" | "lastName">;

export type UserSetting = {
  id: string;
  baseCurrency: string;
  createdAt: string;
  updatedAt: string;
};

export type UserMeResponse = UserResponse & {
  settings: UserSetting[];
};

export type OnboardingResponse = {
  user: UserResponse;
  userSettings: UserSetting[];
}
