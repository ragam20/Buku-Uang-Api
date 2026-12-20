import type { IExchangeRateService } from "../services/exchange-rate.service.js";

export const EXCHANGE_RATE_SYNC_JOB = "exchange-rate.sync";

export class ExchangeRateJob {
  constructor(private readonly exchangeRateService: IExchangeRateService) { }

  public async execute() {
    return this.exchangeRateService.syncRate();
  }
}
