import { sql } from "drizzle-orm";
import { check, date, numeric, pgTable, primaryKey, timestamp, varchar } from "drizzle-orm/pg-core";

export const exchangeRateHistory = pgTable("exchange_rate_history", {
  base: varchar("base", { length: 3 }).notNull(),
  quote: varchar("quote", { length: 3 }).notNull(),
  rate: numeric("rate", { precision: 30, scale: 15 }).notNull(),
  rateDate: date("rate_date", { mode: "string" }).notNull(),
  source: varchar("source").notNull(),
  fetchedAt: timestamp("fetched_at", { withTimezone: true }).notNull(),
},
  (table) => [
    primaryKey({ name: "exchange_rate_history_pkey", columns: [table.base, table.quote, table.rateDate] }),
    check("exchange_rate_history_rate_positive", sql`${table.rate} > 0 AND ${table.rate} <> 'NaN'::numeric`),
  ],
);
