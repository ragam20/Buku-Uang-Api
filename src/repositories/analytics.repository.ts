import { and, eq, gte, isNull, lt, sql } from "drizzle-orm";
import type { Database } from "../db/index.js";
import { transaction } from "../db/schema/transactions.js";
import type { DailyIncomeExpense, GetCategoryBreakdownInput, TransactionExpenseIncomeAndCategory } from "../types/analytics.types.js";
import { transactionDailyTotalsQuery } from "./transaction-daily-totals.query.js";
import { resolvedHistoricalRateQuery } from "./historical-rate.query.js";
import { account } from "../db/schema/accounts.js";
import { category } from "../db/schema/categories.js";

export interface IAnalyticsRepository {
  findDailyIncomeExpense: (userId: string, start: string, end: string, baseCurrency: string) => Promise<DailyIncomeExpense[]>;
  findCategoryBreakdown: (userId: string, start: string, end: string, type: GetCategoryBreakdownInput["type"], baseCurrency: string) => Promise<TransactionExpenseIncomeAndCategory[]>;
}

export class AnalyticsRepository implements IAnalyticsRepository {

  constructor(private readonly db: Database) { }

  findCategoryBreakdown = async (userId: string, start: string, end: string, type: GetCategoryBreakdownInput["type"], baseCurrency: string): Promise<TransactionExpenseIncomeAndCategory[]> => {
    const snapshotRate = sql<string | null>`CASE
      WHEN ${account.currency_code} = ${baseCurrency} THEN 1
      WHEN ${transaction.exchangeRateCurrency} = ${baseCurrency} THEN ${transaction.appliedExchangeRate}
    END`;
    const historicalRate = resolvedHistoricalRateQuery(this.db, {
      base: sql`CASE WHEN (${snapshotRate}) IS NULL THEN ${account.currency_code} END`,
      quote: baseCurrency,
      date: transaction.transactionDate,
    }).as("historical_rate");
    const rate = sql`COALESCE(${snapshotRate}, ${historicalRate.rate})`;

    return this.db.select({
      id: category.id,
      name: category.name,
      amount: sql<string>`trim_scale(COALESCE(SUM(${transaction.amount} * (${rate})), 0))::text`,
      missingSourceCurrency: sql<string | null>`MIN(${account.currency_code}) FILTER (WHERE ${rate} IS NULL)`,
    })
      .from(transaction)
      .innerJoin(category, eq(category.id, transaction.categoryId))
      .innerJoin(account, eq(account.id, transaction.accountId))
      .leftJoinLateral(historicalRate, sql`true`)
      .where(and(
        eq(transaction.userId, userId),
        eq(transaction.type, type),
        gte(transaction.transactionDate, start),
        lt(transaction.transactionDate, end),
        isNull(transaction.deletedAt)
      )).groupBy(category.id, category.name);
  }

  findDailyIncomeExpense = async (userId: string, start: string, end: string, baseCurrency: string): Promise<DailyIncomeExpense[]> => {
    return transactionDailyTotalsQuery(this.db, userId, baseCurrency,
      gte(transaction.transactionDate, start),
      lt(transaction.transactionDate, end),
    );
  }
}
