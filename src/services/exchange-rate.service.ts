import { HttpException } from "../exceptions/http.execption.js";
import type { IExchangeRateRepository } from "../repositories/exchange-rate.repository.js";
import { historicalExchangeRateSchema, type CurrentExchangeRateInput, type HistoricalExchangeRateInput } from "../requests/exchange-rate.request.js";
import { exchangeRatesSchema, type CurrentExchangeRateResponse, type SyncRateResponse } from "../responses/exchangerate.response.js";
import type { ExchangeRateWrite, HistoricalExchangeRate, HistoricalRateResult } from "../types/exchange-rate.types.js";

export interface IExchangeRateService {
  getCurrentRate: (input: CurrentExchangeRateInput) => Promise<CurrentExchangeRateResponse>;
  resolveHistoricalRate(input: HistoricalExchangeRateInput): Promise<HistoricalRateResult>;
  syncRate: () => Promise<SyncRateResponse>;
}

export class ExchangeRateService {
  private readonly exEndpoint: string = "https://api.frankfurter.dev/v2/rates?base=USD";

  constructor(private readonly repo: IExchangeRateRepository) { }

  public async getCurrentRate({ base, quote }: CurrentExchangeRateInput): Promise<CurrentExchangeRateResponse> {
    const isDirect = base === "USD";
    const row = await this.repo.findByPair(isDirect ? base : quote, isDirect ? quote : base);
    if (!row) throw new HttpException(503, "Exchange rate is currently unavailable");

    return {
      base,
      quote,
      rate: isDirect ? row.rate : row.inverseRate,
      rateDate: row.rateDate,
      provider: row.provider,
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  public async resolveHistoricalRate(input: HistoricalExchangeRateInput): Promise<HistoricalRateResult> {
    const { base, quote, date } = historicalExchangeRateSchema.parse(input);
    if (base === quote) return { found: true, rate: "1", rateDate: null, method: "same_currency" };

    const selected = await this.repo.findResolvedHistoricalRate(base, quote, date);
    return selected ? { found: true, ...selected } : { found: false };
  }

  public async syncRate(): Promise<SyncRateResponse> {
    const response = await fetch(this.exEndpoint, {
      signal: AbortSignal.timeout(15_000)
    })

    if (!response.ok) {
      throw new Error(
        `frankfurter API error: ${response.status}`
      )
    }

    const body = await response.text();
    const fetchedAt = new Date();
    const payload: unknown = JSON.parse(body, (key: string, value: unknown, context?: { source?: string }) => {
      if (key === "rate" && typeof value === "number") {
        return { value, decimal: context?.source };
      }
      return value;
    });
    const rates = exchangeRatesSchema.parse(payload).filter(({ base, quote }) => base !== quote);
    const latestByQuote = new Map<string, ExchangeRateWrite>();
    const historicalRates: HistoricalExchangeRate[] = [];

    for (const { base, quote, rate, date: rateDate } of rates) {
      const latest = latestByQuote.get(quote);
      if (!latest || latest.rateDate <= rateDate) {
        latestByQuote.set(quote, { base, quote, rate: rate.value.toString(), rateDate, provider: "frankfurter" });
      }
      historicalRates.push({ base, quote, rate: rate.decimal, rateDate, source: "frankfurter", fetchedAt });
    }

    await this.repo.upsertMany([...latestByQuote.values()], historicalRates);
    return { syncCount: rates.length };
  }
}
