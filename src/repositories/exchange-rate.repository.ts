import { sql } from "drizzle-orm";
import type { Database } from "../db/index.js";
import { exchangeRate } from "../db/schema/exchange_rates.js";
import type { NewExchangeRate } from "../types/exchange-rate.types.js";

type ExchangeRateWrite = Omit<NewExchangeRate, "id" | "createdAt" | "updatedAt" | "rateDate"> & {
  rateDate: string;
};

export interface IExchangeRateRepository {
  upsertMany: (newExchangeRates: ExchangeRateWrite[]) => Promise<void>;
}

export class ExchangeRateRepository {
  constructor(private readonly db: Database) { }

  public async upsertMany(newExchangeRates: ExchangeRateWrite[]) {
    if (newExchangeRates.length === 0) {
      return;
    }

    await this.db.insert(exchangeRate)
      .values(newExchangeRates)
      .onConflictDoUpdate({
        target: [exchangeRate.base, exchangeRate.quote],
        set: {
          rate: sql`excluded.rate`,
          rateDate: sql`excluded.rate_date`,
          provider: sql`excluded.provider`,
          updatedAt: sql`now()`,
        },
        setWhere: sql`${exchangeRate.rateDate} is null or excluded.rate_date >= ${exchangeRate.rateDate}`,
      })
  }
}
