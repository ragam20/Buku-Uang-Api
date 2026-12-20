import type { exchangeRateHistory } from "../db/schema/exchange_rate_history.js";
import type { exchangeRate } from "../db/schema/exchange_rates.js";


export type ExchangeRate = typeof exchangeRate.$inferSelect;
export type NewExchangeRate = typeof exchangeRate.$inferInsert;

export type ExchangeRateWrite = Omit<NewExchangeRate, "id" | "createdAt" | "updatedAt" | "rateDate"> & {
  rateDate: string;
};

export type HistoricalExchangeRate = typeof exchangeRateHistory.$inferSelect;

export type HistoricalRateCandidate = Pick<HistoricalExchangeRate, "rate" | "rateDate"> & {
  method: "direct" | "inverse" | "usd_cross";
};

export type HistoricalRateResult =
  | ({ found: true } & HistoricalRateCandidate)
  | { found: true; rate: "1"; rateDate: null; method: "same_currency" }
  | { found: false };
