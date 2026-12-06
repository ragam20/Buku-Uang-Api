import type z from "zod";
import type { transaction } from "../db/schema/transactions.js";
import type { createTransactionRequest } from "../requests/transaction.request.js";

export type Transaction = typeof transaction.$inferSelect;
export type NewTransaction = typeof transaction.$inferInsert;

export type CreateTransactionInput = z.input<typeof createTransactionRequest>;
