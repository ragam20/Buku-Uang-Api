import z from "zod";
import type { CurrentExchangeRateInput } from "../requests/exchange-rate.request.js";

export const exchangeRateSchema = z.object({
  date: z.iso.date().refine((date) => !date.startsWith("0000-"), "Year must be at least 0001"),
  base: z.literal("USD"),

  // Provider quote symbols include IDR and AAVE. The database allows up to 10 characters.
  quote: z.string().regex(/^[A-Z]{3,10}$/),
  rate: z.object({
    value: z.number().positive(),
    decimal: z.string().regex(/^\d+(?:\.\d+)?(?:e[+-]?\d+)?$/i),
  }),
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
