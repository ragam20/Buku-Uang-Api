import type { Transaction, TransactionAccountSummary } from "../types/transaction.types.js";
import type { CategoryResponse } from "./category.response.js";

export type TransactionSummaryResponse = {
  currency: string;
  income: string;
  expense: string;
  netTotal: string;
};

export type CreateTransactionResponse = {
  type: string;
  transactionId: string;
  rate?: number;
  appliedExchangeRate?: string | null;
  exchangeRateCurrency?: string | null;
};

export type TransactionResponse = {
  id: string;
  name: string;
  description: string | null;
  amount: string;
  appliedExchangeRate: string | null;
  exchangeRateCurrency?: string | null;
  destinationAmount: string | null;
  type: Transaction["type"];
  transactionDate: string;

  category: CategoryResponse | null;

  account: TransactionAccountSummary | null;
  sourceAccount: TransactionAccountSummary | null;
  destinationAccount: TransactionAccountSummary | null;

  createdAt: string;
  updatedAt: string;
};
