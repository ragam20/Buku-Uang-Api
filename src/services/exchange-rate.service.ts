import { HttpException } from "../exceptions/http.execption.js";
import type { IExchangeRateRepository } from "../repositories/exchange-rate.repository.js";
import type { CurrentExchangeRateInput } from "../requests/exchange-rate.request.js";
import { exchangeRatesSchema, type CurrentExchangeRateResponse, type SyncRateResponse } from "../responses/exchangerate.response.js";

export interface IExchangeRateService {
  getCurrentRate: (input: CurrentExchangeRateInput) => Promise<CurrentExchangeRateResponse>;
  syncRate: () => Promise<SyncRateResponse>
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

  public async syncRate(): Promise<SyncRateResponse> {
    const response = await fetch(this.exEndpoint, {
      signal: AbortSignal.timeout(15_000)
    })

    if (!response.ok) {
      throw new Error(
        `frankfurter API error: ${response.status}`
      )
    }

    const rates = exchangeRatesSchema.parse(await response.json());

    const exchangeRates = rates
      .filter((item) => item.base !== item.quote)
      .map((item) => ({
        base: item.base,
        quote: item.quote,
        rate: item.rate.toString(),
        rateDate: item.date,
        provider: "frankfurter",
      }));

    await this.repo.upsertMany(exchangeRates);

    return {
      syncCount: exchangeRates.length,
    }
  }
}
