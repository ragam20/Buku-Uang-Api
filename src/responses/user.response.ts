export type UserResponse = {
  id: string;
  firstName: string;
  lastName: string | null;
  email: string | null;
  imgUrl: string | null;
  emailVerifiedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type UserSetting = {
  id: string;
  baseCurrency: string;
  createdAt: string;
  updatedAt: string;
};

export type OnboardingResponse = {
  user: UserResponse;
  userSettings: UserSetting[];
}
