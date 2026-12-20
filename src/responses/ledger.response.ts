import type { Transaction } from "../types/transaction.types.js";
import type { AccountResponse } from "./account.response.js";
import type { CategoryResponse } from "./category.response.js";

export type LedgerAccountResponse = Pick<AccountResponse, "id" | "name" | "currency">;

type LedgerTransactionDetails = {
  id: string;
  name: string;
  description: string | null;
  amount: string;
  transactionDate: string;
  category: CategoryResponse | null;
};

type LedgerTransactionResponse = LedgerTransactionDetails & (
  | {
      type: "transfer";
      sourceAccount: LedgerAccountResponse | null;
      destinationAccount: LedgerAccountResponse | null;
      appliedExchangeRate: string | null;
      destinationAmount: string | null;
    }
  | {
      type: Exclude<Transaction["type"], "transfer">;
      sourceAccount: null;
      destinationAccount: null;
      appliedExchangeRate: null;
      destinationAmount: null;
    }
);

export interface LedgerEntryResponse {
  id: string;
  accountId: string;
  transactionId: string;
  amount: string;
  createdAt: string;
  account: LedgerAccountResponse;
  transaction: LedgerTransactionResponse;
}
