import { and, eq, gte, inArray, isNull, lt, sql } from "drizzle-orm";
import type { Database } from "../db/index.js";
import { transaction } from "../db/schema/transactions.js";
import type { DailyIncomeExpense } from "../types/analytics.types.js";
import { resolvedHistoricalRateQuery } from "./historical-rate.query.js";
import { account } from "../db/schema/accounts.js";

export interface IAnalyticsRepository {
  findDailyIncomeExpense: (userId: string, start: string, end: string, baseCurrency: string) => Promise<DailyIncomeExpense[]>;
}

export class AnalyticsRepository implements IAnalyticsRepository {

  constructor(private readonly db: Database) { }

  findDailyIncomeExpense = async (userId: string, start: string, end: string, baseCurrency: string): Promise<DailyIncomeExpense[]> => {
    const groups = this.db.select({
      start: transaction.transactionDate,
      sourceCurrency: account.currency_code,
      snapshotRate: sql<string | null>`CASE
        WHEN ${account.currency_code} = ${baseCurrency} THEN 1
        WHEN ${transaction.exchangeRateCurrency} = ${baseCurrency} THEN ${transaction.appliedExchangeRate}
      END`.as("snapshot_rate"),
      income: sql<string>`COALESCE(SUM(${transaction.amount}) FILTER (WHERE ${transaction.type} = 'income'), 0)`.as("income"),
      expense: sql<string>`COALESCE(SUM(${transaction.amount}) FILTER (WHERE ${transaction.type} = 'expense'), 0)`.as("expense"),
    })
      .from(transaction)
      .innerJoin(account, eq(transaction.accountId, account.id))
      .where(
        and(
          eq(transaction.userId, userId),
          gte(transaction.transactionDate, start),
          lt(transaction.transactionDate, end),
          isNull(transaction.deletedAt),
          inArray(transaction.type, ["income", "expense"])
        )
      )
      .groupBy(transaction.transactionDate, account.currency_code, sql`snapshot_rate`)
      .as("transaction_groups");

    const historicalRate = resolvedHistoricalRateQuery(this.db, {
      base: sql`CASE WHEN ${groups.snapshotRate} IS NULL THEN ${groups.sourceCurrency} END`,
      quote: baseCurrency,
      date: groups.start,
    }).as("historical_rate");
    const rate = sql`COALESCE(${groups.snapshotRate}, ${historicalRate.rate})`;

    return this.db.select({
      start: groups.start,
      missingSourceCurrency: sql<string | null>`MIN(${groups.sourceCurrency}) FILTER (
        WHERE ${rate} IS NULL
      )`,
      income: sql<string>`trim_scale(COALESCE(SUM(${groups.income} * (${rate})), 0))::text`,
      expense: sql<string>`trim_scale(COALESCE(SUM(${groups.expense} * (${rate})), 0))::text`,
    }).from(groups)
      .leftJoinLateral(historicalRate, sql`true`)
      .groupBy(groups.start)
      .orderBy(groups.start);
  }
}
