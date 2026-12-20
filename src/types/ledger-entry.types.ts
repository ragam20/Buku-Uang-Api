import type { ledgerEntries } from "../db/schema/ledger_entries.js";

export type LedgerEntry = typeof ledgerEntries.$inferSelect;
export type NewLedgerEntry = Pick<LedgerEntry, "accountId" | "transactionId" | "amount">;
