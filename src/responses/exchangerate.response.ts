import z from "zod";
import type { CurrentExchangeRateInput } from "../requests/exchange-rate.request.js";

// Both regexes use ^ and $ to match the whole string.
// The date pattern matches four digits, then two groups of two digits separated by hyphens (YYYY-MM-DD).
// The quote pattern uses [A-Z]{3,10} to match 3 to 10 uppercase ASCII letters.
export const exchangeRateSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  base: z.literal("USD"),

  // Provider quote symbols include IDR and AAVE. The database allows up to 10 characters.
  quote: z.string().regex(/^[A-Z]{3,10}$/),
  rate: z.number().positive(),
});

export const exchangeRatesSchema = z.array(exchangeRateSchema).min(1);

export type CurrentExchangeRateResponse = CurrentExchangeRateInput & {
  rate: string;
  rateDate: string | null;
  provider: string;
  updatedAt: string;
};

export type SyncRateResponse = {
  syncCount: number;
}
