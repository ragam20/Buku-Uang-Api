import type { User, UserSettings } from "../../src/types/user.types.js";

// Only provide the methods a scenario uses. Unexpected calls fail instead of returning defaults.
export function stub<T>(methods: Partial<NoInfer<T>> = {}): T {
  return methods as T;
}

export const now = new Date("2024-02-29T18:30:00Z");
export const timestamps = { createdAt: now, updatedAt: now };
export const settings: UserSettings = { id: "settings", baseCurrency: "IDR", ...timestamps };
export const profile: Omit<User, "passwordHash"> = {
  id: "user", firstName: "Ayu", lastName: null, username: "ayu01", imgUrl: null,
  email: null, emailVerifiedAt: null, onboardingCompletedAt: null, ...timestamps,
};
