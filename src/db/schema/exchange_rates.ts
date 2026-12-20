import { sql } from "drizzle-orm";
import { check, date, numeric, pgTable, timestamp, uniqueIndex, uuid, varchar } from "drizzle-orm/pg-core";

export const exchangeRate = pgTable("exchange_rates", {
  id: uuid("id").primaryKey().defaultRandom(),
  base: varchar("base", { length: 10 }).notNull(),
  quote: varchar("quote", { length: 10 }).notNull(),
  rate: numeric("rate", { precision: 33, scale: 18 }).notNull(),
  // Legacy rows only have a fetch timestamp. The first sync sets their provider date.
  rateDate: date("rate_date"),
  provider: varchar("provider", { length: 255 }).notNull(),

  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow()
},
  (table) => [
    uniqueIndex("exchange_rates_pair_idx").on(table.base, table.quote),
    check("exchange_rates_positive_rate", sql`${table.rate} > 0`),
    check("exchange_rates_different_currency", sql`${table.base} <> ${table.quote}`)
  ],
);
