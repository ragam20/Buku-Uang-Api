import { and, eq, sql } from "drizzle-orm";
import type { Database } from "../db/index.js";
import { exchangeRate } from "../db/schema/exchange_rates.js";
import type { ExchangeRate, NewExchangeRate } from "../types/exchange-rate.types.js";

type ExchangeRateWrite = Omit<NewExchangeRate, "id" | "createdAt" | "updatedAt" | "rateDate"> & {
  rateDate: string;
};

type StoredExchangeRate = Pick<ExchangeRate, "rate" | "rateDate" | "provider" | "updatedAt"> & {
  inverseRate: string;
};

export interface IExchangeRateRepository {
  findByPair: (base: string, quote: string) => Promise<StoredExchangeRate | undefined>;
  upsertMany: (newExchangeRates: ExchangeRateWrite[]) => Promise<void>;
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
