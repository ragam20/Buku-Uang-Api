import type { userSettings } from "../db/schema/user_settings.js";
import type { user } from "../db/schema/users.js";

export type User = typeof user.$inferSelect;
export type NewUser = typeof user.$inferInsert;
export type UserSettings = Omit<typeof userSettings.$inferSelect, "userId" | "deletedAt">;
export type UserWithSettings = Omit<User, "passwordHash"> & {
  settings: UserSettings[];
};
