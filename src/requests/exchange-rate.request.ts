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
