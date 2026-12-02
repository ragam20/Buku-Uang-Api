import z from "zod";

export const exchangeRateSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  base: z.literal("USD"),
  quote: z.string().regex(/^[A-Z]{3}$/),
  rate: z.number().positive(),
});

export const exchangeRatesSchema = z.array(exchangeRateSchema).min(1);

export type SyncRateResponse = {
  syncCount: number;
}
