import type z from "zod";
import type { transaction } from "../db/schema/transactions.js";
import type { createTransactionRequest } from "../requests/transaction.request.js";
import type { Category } from "./category.types.js";
import type { Account } from "./account.types.js";

export type TransactionSummaryResult = {
  income: string;
  expense: string;
  netTotal: string;
  missingSourceCurrency: string | null;
};

export type Transaction = typeof transaction.$inferSelect;
export type NewTransaction = typeof transaction.$inferInsert;
export type TransactionChanges = Partial<Pick<Transaction,
  "name" | "description" | "transactionDate" | "categoryId" | "amount" | "accountId"
  | "sourceAccountId" | "destinationAccountId" | "appliedExchangeRate" | "exchangeRateCurrency" | "destinationAmount"
>>;

export type CreateTransactionInput = z.input<typeof createTransactionRequest>;

export type NewIncomeExpense = NewTransaction & {
  type: "income" | "expense";
  accountId: string;
  categoryId: string;
};

export type NewTransfer = NewTransaction & {
  type: "transfer";
  sourceAccountId: string;
  destinationAccountId: string;
  destinationAmount: string;
  appliedExchangeRate: string;
};

export type TransferCalculationInput = {
  amount: string;
  rate: string;
  sourceScale: number;
  destinationScale: number;
  balances?: { source: string; destination: string };
};

export type TransferCalculation = {
  validAmount: boolean;
  validRate: boolean;
  rateIsOne: boolean;
  destinationAmount: string;
  validDestinationAmount: boolean;
  balancesFit: boolean;
};

export type TransactionAccountSummary = Pick<Account, "id" | "name"> & {
  currencyCode: Account["currency_code"];
};

export type TransactionResult = Pick<Transaction,
  "id" | "name" | "description" | "amount" | "appliedExchangeRate" | "exchangeRateCurrency" | "destinationAmount"
  | "type" | "transactionDate" | "createdAt" | "updatedAt"
> & {
  category: Pick<Category, "id" | "name" | "parentId" | "categoryType"> | null;
  account: TransactionAccountSummary | null;
  sourceAccount: TransactionAccountSummary | null;
  destinationAccount: TransactionAccountSummary | null;
};

export type TransactionPage = { items: TransactionResult[]; total: number };
