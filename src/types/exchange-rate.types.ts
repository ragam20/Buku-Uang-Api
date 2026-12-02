import { exchangeRate } from "../db/schema/exchange_rates.js";


export type ExchangeRate = typeof exchangeRate.$inferSelect;
export type NewExchangeRate = typeof exchangeRate.$inferInsert;
