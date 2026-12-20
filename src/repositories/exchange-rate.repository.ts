import { and, eq, inArray, sql } from "drizzle-orm";
import type { Database } from "../db/index.js";
import { exchangeRateHistory } from "../db/schema/exchange_rate_history.js";
import { exchangeRate } from "../db/schema/exchange_rates.js";
import type { ExchangeRate, ExchangeRateWrite, HistoricalExchangeRate, HistoricalRateCandidate } from "../types/exchange-rate.types.js";
import { historicalPairQuery, historicalUsdCrossQuery, resolvedHistoricalRateQuery } from "./historical-rate.query.js";

type StoredExchangeRate = Pick<ExchangeRate, "rate" | "rateDate" | "provider" | "updatedAt"> & {
  inverseRate: string;
};

export interface IExchangeRateRepository {
  findByPair: (base: string, quote: string) => Promise<StoredExchangeRate | undefined>;
  findUsdCrossRate(base: string, quote: string, executor: Pick<Database, "select">): Promise<string | null>;
  upsertMany(latestRates: ExchangeRateWrite[], historicalRates: HistoricalExchangeRate[]): Promise<void>;
  upsertHistoricalMany(rates: HistoricalExchangeRate[], executor?: Pick<Database, "insert">): Promise<void>;
  findHistoricalOnDate(base: string, quote: string, date: string): Promise<HistoricalExchangeRate | undefined>;
  findHistoricalAtOrBefore(base: string, quote: string, date: string, executor?: Pick<Database, "select">):
    Promise<{ rate: string; rateDate: string; inverseRate: string } | undefined>;
  findHistoricalUsdCrossRate(base: string, quote: string, date: string, executor?: Pick<Database, "select">):
    Promise<{ rate: string; rateDate: string; usdToBase: string; usdToQuote: string } | undefined>;
  findHistoricalSnapshotRate(base: string, quote: string, date: string, executor: Pick<Database, "select">): Promise<string | undefined>;
  findResolvedHistoricalRate(base: string, quote: string, date: string): Promise<HistoricalRateCandidate | undefined>;
}

export class ExchangeRateRepository {
  constructor(private readonly db: Database) { }

  public async findByPair(base: string, quote: string): Promise<StoredExchangeRate | undefined> {
    const [row] = await this.db.select({
      rate: exchangeRate.rate,
      // Keep enough intermediate precision to avoid double rounding at 18 decimal places.
      inverseRate: sql<string>`round(1::numeric(60, 54) / ${exchangeRate.rate}, 18)::text`,
      rateDate: exchangeRate.rateDate,
      provider: exchangeRate.provider,
      updatedAt: exchangeRate.updatedAt,
    }).from(exchangeRate)
      .where(and(eq(exchangeRate.base, base), eq(exchangeRate.quote, quote)));
    return row;
  }

  public async findUsdCrossRate(base: string, quote: string, executor: Pick<Database, "select">): Promise<string | null> {
    const usdQuote = (code: string) => code === "USD" ? sql`1::numeric` :
      sql`max(${exchangeRate.rate}) FILTER (WHERE ${exchangeRate.quote} = ${code})`;

    // Keep the division's intermediate precision above the stored 18-decimal scale.
    const [row] = await executor.select({
      rate: sql<string | null>`round((${usdQuote(quote)})::numeric(80, 54) / (${usdQuote(base)}), 18)::text`,
    }).from(exchangeRate)
      .where(and(eq(exchangeRate.base, "USD"), inArray(exchangeRate.quote, [base, quote])));
    return row?.rate ?? null;
  }

  public async upsertMany(latestRates: ExchangeRateWrite[], historicalRates: HistoricalExchangeRate[]): Promise<void> {
    if (latestRates.length === 0 && historicalRates.length === 0) return;

    await this.db.transaction(async (tx) => {
      if (latestRates.length > 0) {
        await tx.insert(exchangeRate)
          .values(latestRates)
          .onConflictDoUpdate({
            target: [exchangeRate.base, exchangeRate.quote],
            set: {
              rate: sql`excluded.rate`,
              rateDate: sql`excluded.rate_date`,
              provider: sql`excluded.provider`,
              updatedAt: sql`now()`,
            },
            setWhere: sql`${exchangeRate.rateDate} is null or excluded.rate_date >= ${exchangeRate.rateDate}`,
          });
      }
      await this.upsertHistoricalMany(historicalRates, tx);
    });
  }

  public async upsertHistoricalMany(rates: HistoricalExchangeRate[], executor: Pick<Database, "insert"> = this.db): Promise<void> {
    if (rates.length === 0) return;

    const observations = new Map(rates.map((row) => [`${row.base}/${row.quote}/${row.rateDate}`, row]));
    await executor.insert(exchangeRateHistory)
      .select(sql`
        SELECT base, quote, round(rate, 15), "rateDate", source, "fetchedAt"
        FROM jsonb_to_recordset(${JSON.stringify([...observations.values()])}::jsonb) AS observation(
          base text, quote text, rate numeric, "rateDate" date, source text, "fetchedAt" timestamptz
        )
        WHERE base ~ '^[A-Z]{3}$' AND quote ~ '^[A-Z]{3}$' AND base <> quote
          AND round(rate, 15) > 0 AND round(rate, 15) < 1000000000000000
      `)
      .onConflictDoUpdate({
        target: [exchangeRateHistory.base, exchangeRateHistory.quote, exchangeRateHistory.rateDate],
        set: {
          rate: sql`excluded.rate`,
          source: sql`excluded.source`,
          fetchedAt: sql`excluded.fetched_at`,
        },
      });
  }

  public async findHistoricalOnDate(base: string, quote: string, date: string): Promise<HistoricalExchangeRate | undefined> {
    const [row] = await this.db.select().from(exchangeRateHistory).where(and(
      eq(exchangeRateHistory.base, base),
      eq(exchangeRateHistory.quote, quote),
      eq(exchangeRateHistory.rateDate, date),
    ));
    return row;
  }

  public async findHistoricalAtOrBefore(base: string, quote: string, date: string, executor: Pick<Database, "select"> = this.db) {
    const [row] = await historicalPairQuery(executor, { base, quote, date });
    return row;
  }

  public async findHistoricalUsdCrossRate(base: string, quote: string, date: string, executor: Pick<Database, "select"> = this.db) {
    const [row] = await historicalUsdCrossQuery(executor, { base, quote, date });
    return row;
  }

  public async findHistoricalSnapshotRate(base: string, quote: string, date: string, executor: Pick<Database, "select">) {
    const historical = resolvedHistoricalRateQuery(executor, { base, quote, date }).as("historical");
    const rate = sql`round(${historical.rate}, 18)`;
    const [row] = await executor.select({ rate: sql<string>`trim_scale(${rate})::text` })
      .from(historical).where(sql`${rate} > 0 AND ${rate} < 1000000000000000`);
    return row?.rate;
  }

  public async findResolvedHistoricalRate(base: string, quote: string, date: string): Promise<HistoricalRateCandidate | undefined> {
    const [row] = await resolvedHistoricalRateQuery(this.db, { base, quote, date });
    return row;
  }
}
