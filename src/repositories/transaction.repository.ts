import { and, asc, desc, eq, exists, ilike, isNull, or, sql } from "drizzle-orm";
import { transactionDailyTotalsQuery } from "./transaction-daily-totals.query.js";
import { alias } from "drizzle-orm/pg-core";
import type { Database } from "../db/index.js";
import { account, category, transaction } from "../db/schema/index.js";
import type { NewIncomeExpense, NewTransfer, Transaction, TransactionChanges, TransactionPage, TransactionResult, TransactionSummaryResult, TransferCalculation, TransferCalculationInput } from "../types/transaction.types.js";
import type { ListTransactionInput } from "../requests/transaction.request.js";

const sourceAccount = alias(account, "source_account");
const destinationAccount = alias(account, "destination_account");

const amountUpperBound = "10000000000000000";
const rateUpperBound = "1000000000000000";

export interface ITransactionRepository {
  findSummary(userId: string, date: string, baseCurrency: string): Promise<TransactionSummaryResult | undefined>;
  create: (newTransaction: NewIncomeExpense | NewTransfer, executor?: Pick<Database, "insert">) => Promise<Transaction>;
  calculateTransfer(input: TransferCalculationInput, executor: Pick<Database, "execute">): Promise<TransferCalculation>;
  delete: (userId: string, transactionId: string, executor: Pick<Database, "delete">) => Promise<{ id: string } | undefined>;
  update(userId: string, transactionId: string, changes: TransactionChanges, executor: Pick<Database, "update">): Promise<void>;
  findForWrite(userId: string, transactionId: string, executor: Pick<Database, "select">, lock?: boolean): Promise<Transaction | undefined>;
  findAll: (userId: string, limit: number, offset: number, input?: ListTransactionInput) => Promise<TransactionPage>;
  findById: (userId: string, transactionId: string, executor?: Pick<Database, "select">) => Promise<TransactionResult | undefined>;
}

export class TransactionRepository implements ITransactionRepository {
  constructor(private readonly db: Database) { }

  public async findSummary(userId: string, date: string, baseCurrency: string): Promise<TransactionSummaryResult | undefined> {
    const [day] = await transactionDailyTotalsQuery(this.db, userId, baseCurrency, eq(transaction.transactionDate, date));
    return day;
  }

  public async create(newTransaction: NewIncomeExpense | NewTransfer, executor: Pick<Database, "insert"> = this.db): Promise<Transaction> {
    const [created] = await executor.insert(transaction).values(newTransaction).returning();
    if (!created) throw new Error("Transaction insert returned no row");
    return created;
  };

  public async calculateTransfer(
    { amount, rate, sourceScale, destinationScale, balances }: TransferCalculationInput,
    executor: Pick<Database, "execute">,
  ): Promise<TransferCalculation> {
    const balancesFit = balances ? sql`
      abs(${balances.source}::numeric - amount) < ${amountUpperBound}::numeric
        AND abs(${balances.destination}::numeric + received) < ${amountUpperBound}::numeric
    ` : sql`true`;
    const { rows: [calculated] } = await executor.execute<TransferCalculation>(sql`
      WITH input AS (
        SELECT ${amount}::numeric AS amount, ${rate}::numeric AS rate
      ), converted AS (
        SELECT amount, rate, round(amount * rate, ${destinationScale}::integer) AS received
        FROM input
      )
      SELECT
        amount > 0 AND amount < ${amountUpperBound}::numeric
          AND amount = trunc(amount, ${sourceScale}::integer) AS "validAmount",
        rate > 0 AND rate < ${rateUpperBound}::numeric AND rate = trunc(rate, 18) AS "validRate",
        rate = 1 AS "rateIsOne",
        received::text AS "destinationAmount",
        received > 0 AND received < ${amountUpperBound}::numeric AS "validDestinationAmount",
        ${balancesFit} AS "balancesFit"
      FROM converted
    `);
    if (!calculated) throw new Error("Transfer calculation returned no row");
    return calculated;
  }

  public async delete(userId: string, transactionId: string, executor: Pick<Database, "delete">): Promise<{ id: string } | undefined> {
    const [row] = await executor
      .delete(transaction)
      .where(activeTransaction(userId, transactionId))
      .returning({ id: transaction.id });
    return row;
  };

  public async update(
    userId: string, transactionId: string, changes: TransactionChanges, executor: Pick<Database, "update">,
  ): Promise<void> {
    await executor.update(transaction).set(changes).where(activeTransaction(userId, transactionId));
  }

  public async findForWrite(
    userId: string, transactionId: string, executor: Pick<Database, "select">, lock = false,
  ): Promise<Transaction | undefined> {
    const query = executor.select().from(transaction).where(activeTransaction(userId, transactionId));
    const [row] = await (lock ? query.for("update") : query);
    return row;
  }

  public async findAll(userId: string, limit: number, offset: number, input?: ListTransactionInput): Promise<TransactionPage> {
    const order = input?.sortBy === "desc" ? desc : asc;
    const pattern = input?.search ? `%${input.search}%` : undefined;

    const searchFilter = pattern === undefined ? undefined : or(
      ilike(transaction.name, pattern),
      exists(this.db.select({ id: account.id }).from(account).where(and(
        eq(account.userId, userId),
        isNull(account.deletedAt),
        or(
          eq(account.id, transaction.accountId),
          eq(account.id, transaction.sourceAccountId),
          eq(account.id, transaction.destinationAccountId),
        ),
        ilike(account.name, pattern),
      ))),
    );
    const filters = and(
      eq(transaction.userId, userId),
      isNull(transaction.deletedAt),
      input?.activeDate ? eq(transaction.transactionDate, input.activeDate) : undefined,
      input?.type ? eq(transaction.type, input.type) : undefined,
      searchFilter,
    );

    const items = await this.db.select({
      id: transaction.id,
      name: transaction.name,
      description: transaction.description,
      amount: transaction.amount,
      appliedExchangeRate: transaction.appliedExchangeRate,
      exchangeRateCurrency: transaction.exchangeRateCurrency,
      destinationAmount: transaction.destinationAmount,
      type: transaction.type,
      transactionDate: transaction.transactionDate,

      category: {
        id: category.id,
        name: category.name,
        parentId: category.parentId,
        categoryType: category.categoryType,
      },

      account: {
        id: account.id,
        name: account.name,
        currencyCode: account.currency_code,
      },

      sourceAccount: {
        id: sourceAccount.id,
        name: sourceAccount.name,
        currencyCode: sourceAccount.currency_code,
      },
      destinationAccount: {
        id: destinationAccount.id,
        name: destinationAccount.name,
        currencyCode: destinationAccount.currency_code,
      },

      createdAt: transaction.createdAt,
      updatedAt: transaction.updatedAt,
    }).from(transaction)
      .leftJoin(category, and(
        eq(category.id, transaction.categoryId), eq(category.userId, userId), isNull(category.deletedAt),
      ))
      .leftJoin(account, and(
        eq(account.id, transaction.accountId), eq(account.userId, userId), isNull(account.deletedAt),
      ))
      .leftJoin(sourceAccount, and(
        eq(sourceAccount.id, transaction.sourceAccountId), eq(sourceAccount.userId, userId), isNull(sourceAccount.deletedAt),
      ))
      .leftJoin(destinationAccount, and(
        eq(destinationAccount.id, transaction.destinationAccountId), eq(destinationAccount.userId, userId), isNull(destinationAccount.deletedAt),
      ))
      .where(filters)
      .orderBy(order(sql`lower(${transaction.name})`), desc(transaction.createdAt), desc(transaction.id))
      .limit(limit)
      .offset(offset);

    const total = await this.db.$count(transaction, filters);
    return { items, total };
  };

  public async findById(userId: string, transactionId: string, executor: Pick<Database, "select"> = this.db): Promise<TransactionResult | undefined> {
    const [row] = await executor.select({
      id: transaction.id,
      name: transaction.name,
      description: transaction.description,
      amount: transaction.amount,
      appliedExchangeRate: transaction.appliedExchangeRate,
      exchangeRateCurrency: transaction.exchangeRateCurrency,
      destinationAmount: transaction.destinationAmount,
      type: transaction.type,
      transactionDate: transaction.transactionDate,

      category: {
        id: category.id,
        name: category.name,
        parentId: category.parentId,
        categoryType: category.categoryType,
      },

      account: {
        id: account.id,
        name: account.name,
        currencyCode: account.currency_code,
      },

      sourceAccount: {
        id: sourceAccount.id,
        name: sourceAccount.name,
        currencyCode: sourceAccount.currency_code,
      },
      destinationAccount: {
        id: destinationAccount.id,
        name: destinationAccount.name,
        currencyCode: destinationAccount.currency_code,
      },

      createdAt: transaction.createdAt,
      updatedAt: transaction.updatedAt,
    })
      .from(transaction)
      .leftJoin(category, and(
        eq(category.id, transaction.categoryId), eq(category.userId, userId), isNull(category.deletedAt),
      ))
      .leftJoin(account, and(
        eq(account.id, transaction.accountId), eq(account.userId, userId), isNull(account.deletedAt),
      ))
      .leftJoin(sourceAccount, and(
        eq(sourceAccount.id, transaction.sourceAccountId), eq(sourceAccount.userId, userId), isNull(sourceAccount.deletedAt),
      ))
      .leftJoin(destinationAccount, and(
        eq(destinationAccount.id, transaction.destinationAccountId), eq(destinationAccount.userId, userId), isNull(destinationAccount.deletedAt),
      ))
      .where(activeTransaction(userId, transactionId));

    return row;
  };
}

function activeTransaction(userId: string, transactionId: string) {
  return and(eq(transaction.id, transactionId), eq(transaction.userId, userId), isNull(transaction.deletedAt));
}
