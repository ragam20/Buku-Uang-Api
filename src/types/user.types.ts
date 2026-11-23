import type { userSettings } from "../db/schema/user_settings.js";
import type { user } from "../db/schema/users.js";

export type User = typeof user.$inferSelect;
export type NewUser = typeof user.$inferInsert;
export type UserSettings = Pick<typeof userSettings.$inferSelect, "baseCurrency">;
