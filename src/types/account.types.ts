import type { account } from "../db/schema/accounts.js";

export type Account = typeof account.$inferSelect;

