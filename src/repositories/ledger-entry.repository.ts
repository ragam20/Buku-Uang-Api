import { and, asc, count, desc, eq, gte, ilike, isNull, lte } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { Database } from "../db/index.js";
import { account, category, currency, ledgerEntries, transaction } from "../db/schema/index.js";
import type { ListLedgerEntriesInput } from "../requests/ledger-entry.request.js";
import type { Account, AccountCurrency } from "../types/account.types.js";
import type { Category } from "../types/category.types.js";
import type { LedgerEntry, NewLedgerEntry } from "../types/ledger-entry.types.js";
import type { Transaction } from "../types/transaction.types.js";

const sourceAccount = alias(account, "source_account");
const destinationAccount = alias(account, "destination_account");
const sourceCurrency = alias(currency, "source_currency");
const destinationCurrency = alias(currency, "destination_currency");

type LedgerAccount = Pick<Account, "id" | "name" | "currency_code">;

export type LedgerEntryRow = {
  entry: Pick<LedgerEntry, "id" | "accountId" | "transactionId" | "amount" | "createdAt">;
  account: LedgerAccount;
  currency: AccountCurrency;
  transaction: Pick<Transaction, "id" | "name" | "description" | "type" | "amount" | "transactionDate" | "appliedExchangeRate" | "destinationAmount">;
  category: Pick<Category, "id" | "name" | "parentId" | "categoryType"> | null;
  sourceAccount: LedgerAccount | null;
  sourceCurrency: AccountCurrency | null;
  destinationAccount: LedgerAccount | null;
  destinationCurrency: AccountCurrency | null;
};

export interface ILedgerEntryRepository {
  create(input: NewLedgerEntry, executor?: Pick<Database, "insert">): Promise<LedgerEntry>;
  list(userId: string, limit: number, offset: number, input: ListLedgerEntriesInput): Promise<{ items: LedgerEntryRow[]; total: number }>;
  findByTxId: (transactionId: string, executor: Pick<Database, "select">) => Promise<LedgerEntry[]>;
  deleteByTxId(transactionId: string, executor: Pick<Database, "delete">): Promise<void>;
}

export class LedgerEntryRepository implements ILedgerEntryRepository {
  constructor(private readonly db: Database) { }

  public async create(input: NewLedgerEntry, executor: Pick<Database, "insert"> = this.db): Promise<LedgerEntry> {
    const [created] = await executor.insert(ledgerEntries).values(input).returning();
    if (!created) throw new Error("Ledger entry insert returned no row");
    return created;
  }

  public async findByTxId(transactionId: string, executor: Pick<Database, "select">): Promise<LedgerEntry[]> {
    return executor.select().from(ledgerEntries)
      .where(and(eq(ledgerEntries.transactionId, transactionId), isNull(ledgerEntries.deletedAt)))
      .orderBy(asc(ledgerEntries.accountId));
  }

  public async list(
    userId: string,
    limit: number,
    offset: number,
    { fromDate, toDate, type, search, sortBy }: ListLedgerEntriesInput,
  ): Promise<{ items: LedgerEntryRow[]; total: number }> {
    const escapedSearch = search?.replace(/[\\%_]/g, "\\$&");
    const filters = and(
      eq(account.userId, userId),
      eq(transaction.userId, userId),
      isNull(ledgerEntries.deletedAt),
      fromDate ? gte(transaction.transactionDate, fromDate) : undefined,
      toDate ? lte(transaction.transactionDate, toDate) : undefined,
      type ? eq(transaction.type, type) : undefined,
      escapedSearch ? ilike(account.name, "%" + escapedSearch + "%") : undefined,
    );
    const order = sortBy === "asc" ? asc : desc;
    return this.db.transaction(async (tx) => {
      const items = await tx.select({
        entry: {
          id: ledgerEntries.id,
          accountId: ledgerEntries.accountId,
          transactionId: ledgerEntries.transactionId,
          amount: ledgerEntries.amount,
          createdAt: ledgerEntries.createdAt,
        },
        account: { id: account.id, name: account.name, currency_code: account.currency_code },
        currency: {
          id: currency.id,
          name: currency.name,
          symbol: currency.symbol,
          decimalPlaces: currency.decimalPlaces,
        },
        transaction: {
          id: transaction.id,
          name: transaction.name,
          description: transaction.description,
          type: transaction.type,
          amount: transaction.amount,
          transactionDate: transaction.transactionDate,
          appliedExchangeRate: transaction.appliedExchangeRate,
          destinationAmount: transaction.destinationAmount,
        },
        category: {
          id: category.id,
          name: category.name,
          parentId: category.parentId,
          categoryType: category.categoryType,
        },
        sourceAccount: {
          id: sourceAccount.id,
          name: sourceAccount.name,
          currency_code: sourceAccount.currency_code,
        },
        sourceCurrency: {
          id: sourceCurrency.id,
          name: sourceCurrency.name,
          symbol: sourceCurrency.symbol,
          decimalPlaces: sourceCurrency.decimalPlaces,
        },
        destinationAccount: {
          id: destinationAccount.id,
          name: destinationAccount.name,
          currency_code: destinationAccount.currency_code,
        },
        destinationCurrency: {
          id: destinationCurrency.id,
          name: destinationCurrency.name,
          symbol: destinationCurrency.symbol,
          decimalPlaces: destinationCurrency.decimalPlaces,
        },
      }).from(ledgerEntries)
        .innerJoin(account, eq(ledgerEntries.accountId, account.id))
        .innerJoin(currency, eq(account.currency_code, currency.code))
        .innerJoin(transaction, eq(ledgerEntries.transactionId, transaction.id))
        .leftJoin(category, and(eq(transaction.categoryId, category.id), eq(category.userId, userId)))
        .leftJoin(sourceAccount, and(eq(transaction.sourceAccountId, sourceAccount.id), eq(sourceAccount.userId, userId)))
        .leftJoin(sourceCurrency, eq(sourceAccount.currency_code, sourceCurrency.code))
        .leftJoin(destinationAccount, and(eq(transaction.destinationAccountId, destinationAccount.id), eq(destinationAccount.userId, userId)))
        .leftJoin(destinationCurrency, eq(destinationAccount.currency_code, destinationCurrency.code))
        .where(filters)
        .orderBy(order(transaction.transactionDate), order(ledgerEntries.createdAt), order(ledgerEntries.id))
        .limit(limit)
        .offset(offset);
      const [row] = await tx.select({ total: count() }).from(ledgerEntries)
        .innerJoin(account, eq(ledgerEntries.accountId, account.id))
        .innerJoin(currency, eq(account.currency_code, currency.code))
        .innerJoin(transaction, eq(ledgerEntries.transactionId, transaction.id))
        .where(filters);
      if (!row) throw new Error("Ledger entry count returned no row");
      return { items, total: row.total };
    }, { isolationLevel: "repeatable read", accessMode: "read only" });
  }
}
