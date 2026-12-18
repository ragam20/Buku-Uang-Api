import { and, eq, inArray, isNull, sql, type SQL } from "drizzle-orm";
import type { Database } from "../db/index.js";
import { account, transaction } from "../db/schema/index.js";
import { resolvedHistoricalRateQuery } from "./historical-rate.query.js";

export function transactionDailyTotalsQuery(db: Database, userId: string, baseCurrency: string, ...dateFilters: SQL[]) {
  const groups = db.select({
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
        ...dateFilters,
        isNull(transaction.deletedAt),
        inArray(transaction.type, ["income", "expense"])
      )
    )
    .groupBy(transaction.transactionDate, account.currency_code, sql`snapshot_rate`)
    .as("transaction_groups");

  const historicalRate = resolvedHistoricalRateQuery(db, {
    base: sql`CASE WHEN ${groups.snapshotRate} IS NULL THEN ${groups.sourceCurrency} END`,
    quote: baseCurrency,
    date: groups.start,
  }).as("historical_rate");
  const rate = sql`COALESCE(${groups.snapshotRate}, ${historicalRate.rate})`;

  const income = sql`COALESCE(SUM(${groups.income} * (${rate})), 0)`;
  const expense = sql`COALESCE(SUM(${groups.expense} * (${rate})), 0)`;

  return db.select({
    start: groups.start,
    missingSourceCurrency: sql<string | null>`MIN(${groups.sourceCurrency}) FILTER (
      WHERE ${rate} IS NULL
    )`,
    income: sql<string>`trim_scale(${income})::text`,
    expense: sql<string>`trim_scale(${expense})::text`,
    netTotal: sql<string>`trim_scale(${income} - ${expense})::text`,
  }).from(groups)
    .leftJoinLateral(historicalRate, sql`true`)
    .groupBy(groups.start)
    .orderBy(groups.start);
}
