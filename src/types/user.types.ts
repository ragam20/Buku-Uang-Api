import type { user } from "../db/schema/users.js";

export type User = typeof user.$inferSelect;
export type NewUser = typeof user.$inferInsert;
