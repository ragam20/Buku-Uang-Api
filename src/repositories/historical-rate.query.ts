import { and, desc, eq, lte, sql, type SQLWrapper } from "drizzle-orm";
import { alias, unionAll } from "drizzle-orm/pg-core";
import type { Database } from "../db/index.js";
import { exchangeRateHistory } from "../db/schema/exchange_rate_history.js";
import type { HistoricalRateCandidate } from "../types/exchange-rate.types.js";

type HistoricalRateLookup = {
  base: string | SQLWrapper;
  quote: string | SQLWrapper;
  date: string | SQLWrapper;
};

/**
 * Selects the latest base-to-quote rate on or before the requested date.
 * Includes its reciprocal so the same pair can be used in reverse.
 */
export function historicalPairQuery(db: Pick<Database, "select">, { base, quote, date }: HistoricalRateLookup) {
  return db.select({
    rate: exchangeRateHistory.rate,
    rateDate: exchangeRateHistory.rateDate,
    inverseRate: historicalRatio(sql`1`, exchangeRateHistory.rate).as("inverse_rate"),
  }).from(exchangeRateHistory).where(and(
    eq(exchangeRateHistory.base, base),
    eq(exchangeRateHistory.quote, quote),
    lte(exchangeRateHistory.rateDate, date),
  )).orderBy(desc(exchangeRateHistory.rateDate)).limit(1);
}

/**
 * Derives a base-to-quote rate by dividing USD-to-quote by USD-to-base.
 * Uses the latest date on or before the requested date with both USD rates.
 */
export function historicalUsdCrossQuery(db: Pick<Database, "select">, { base, quote, date }: HistoricalRateLookup) {
  const usdBase = alias(exchangeRateHistory, "usd_base");
  const usdQuote = alias(exchangeRateHistory, "usd_quote");
  return db.select({
    rate: historicalRatio(usdQuote.rate, usdBase.rate).as("rate"),
    rateDate: usdBase.rateDate,
    usdToBase: sql<string>`${usdBase.rate}`.as("usd_to_base"),
    usdToQuote: sql<string>`${usdQuote.rate}`.as("usd_to_quote"),
  }).from(usdBase).innerJoin(usdQuote, and(
    eq(usdQuote.base, "USD"),
    eq(usdQuote.quote, quote),
    eq(usdQuote.rateDate, usdBase.rateDate),
  )).where(and(
    eq(usdBase.base, "USD"),
    eq(usdBase.quote, base),
    lte(usdBase.rateDate, date),
  )).orderBy(desc(usdBase.rateDate)).limit(1);
}

/**
 * Selects the candidate with the latest rate date. For ties, prefers direct,
 * then inverse, then USD cross rates. USD cross applies only to non-USD pairs.
 * Returns no rows when no candidate is available.
 */
export function resolvedHistoricalRateQuery(db: Pick<Database, "select">, { base, quote, date }: HistoricalRateLookup) {
  const direct = historicalPairQuery(db, { base, quote, date }).as("historical_direct");
  const inverse = historicalPairQuery(db, { base: quote, quote: base, date }).as("historical_inverse");
  const cross = historicalUsdCrossQuery(db, { base, quote, date }).as("historical_cross");

  const candidates = unionAll(
    db.select({
      rate: direct.rate,
      rateDate: direct.rateDate,
      method: sql<HistoricalRateCandidate["method"]>`'direct'::text`.as("method"),
      priority: sql<number>`1`.as("priority"),
    }).from(direct),
    db.select({
      rate: sql<string>`${inverse.inverseRate}`.as("rate"),
      rateDate: inverse.rateDate,
      method: sql<HistoricalRateCandidate["method"]>`'inverse'::text`.as("method"),
      priority: sql<number>`2`.as("priority"),
    }).from(inverse),
    db.select({
      rate: cross.rate,
      rateDate: cross.rateDate,
      method: sql<HistoricalRateCandidate["method"]>`'usd_cross'::text`.as("method"),
      priority: sql<number>`3`.as("priority"),
    }).from(cross).where(sql`${base} <> 'USD' AND ${quote} <> 'USD'`),
  ).as("historical_candidates");

  return db.select({ rate: candidates.rate, rateDate: candidates.rateDate, method: candidates.method })
    .from(candidates).orderBy(desc(candidates.rateDate), candidates.priority).limit(1);
}

/**
 * Divides using numeric precision that accommodates ratios as small as 1e-30.
 * Rounds to 45 decimal places and trims trailing fractional zeros.
 */
function historicalRatio(numerator: SQLWrapper, denominator: SQLWrapper) {
  return sql<string>`trim_scale(round(${numerator}::numeric(90, 60) / ${denominator}, 45))`;
}
