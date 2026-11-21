import type { transaction } from "../db/schema/transactions.js";

export type Transaction = typeof transaction.$inferSelect;

