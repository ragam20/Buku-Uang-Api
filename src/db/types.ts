import type { account } from "./schema/accounts.js";
import type { budget } from "./schema/budgets.js";
import type { category } from "./schema/categories.js";
import type { ledgerEntries } from "./schema/ledger_entries.js";
import type { transaction } from "./schema/transactions.js";

export type Account = typeof account.$inferSelect;
export type Budget = typeof budget.$inferSelect;
export type Category = typeof category.$inferSelect;
export type LedgerEntry = typeof ledgerEntries.$inferSelect;
export type Transaction = typeof transaction.$inferSelect;
