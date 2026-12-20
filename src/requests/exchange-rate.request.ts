import * as z from "zod";

const currencyCode = z.string().trim().toUpperCase().pipe(z.enum(["USD", "IDR"]));

export const currentExchangeRateSchema = z.object({
  base: currencyCode,
  quote: currencyCode,
}).refine(({ base, quote }) => base !== quote, {
  path: ["quote"],
  message: "Base and quote currencies must be different",
});

export type CurrentExchangeRateInput = z.infer<typeof currentExchangeRateSchema>;

const historicalCurrencyCode = z.string().trim().regex(/^[A-Za-z]{3}$/).toUpperCase();

export const historicalExchangeRateSchema = z.object({
  base: historicalCurrencyCode,
  quote: historicalCurrencyCode,
  date: z.iso.date().refine((date) => !date.startsWith("0000-"), "Year must be at least 0001"),
});

export type HistoricalExchangeRateInput = z.input<typeof historicalExchangeRateSchema>;
