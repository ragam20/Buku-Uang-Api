import type { IExchangeRateRepository } from "../repositories/exchange-rate.repository.js";
import { exchangeRatesSchema, type SyncRateResponse } from "../responses/exchangerate.response.js";

export interface IExchangeRateService {
  syncRate: () => Promise<SyncRateResponse>
}

export class ExchangeRateService {
  private readonly exEndpoint: string = "https://api.frankfurter.dev/v2/rates?base=USD";

  constructor(private readonly repo: IExchangeRateRepository) { }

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
