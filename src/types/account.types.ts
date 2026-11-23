import type { account } from "../db/schema/accounts.js";
import type { currency } from "../db/schema/currencies.js";

export type Account = typeof account.$inferSelect;

export type AccountCurrency = Pick<typeof currency.$inferSelect, "id" | "name" | "symbol" | "decimalPlaces">;

export interface AccountResponse {
  id: string;
  name: string;
  balance: string;
  currency: {
    id: string;
    code: string;
    name: string;
    symbol: string;
    decimalPlaces: number;
  };
}
