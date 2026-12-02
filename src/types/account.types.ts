import type { account } from "../db/schema/accounts.js";
import type { currency } from "../db/schema/currencies.js";

export type Account = typeof account.$inferSelect;

export type AccountCurrency = Pick<typeof currency.$inferSelect, "id" | "name" | "symbol" | "decimalPlaces">;
