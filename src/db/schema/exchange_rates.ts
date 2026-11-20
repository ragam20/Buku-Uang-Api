import { sql } from "drizzle-orm";
import { check, numeric, pgTable, timestamp, uniqueIndex, uuid, varchar } from "drizzle-orm/pg-core";

export const exchangeRate = pgTable("exchange_rates", {
  id: uuid("id").primaryKey().defaultRandom(),
  base: varchar("base", { length: 10 }).notNull(),
  quote: varchar("quote", { length: 10 }).notNull(),
  rate: numeric("rate", { precision: 30, scale: 15 }).notNull(),
  source: varchar("source", { length: 255 }).notNull(),
  fetchAt: timestamp("fetch_at").defaultNow().$onUpdate(() => new Date()),
},
  (table) => [
    uniqueIndex("exchange_rates_pair_idx").on(table.base, table.quote),
    check("exchange_rates_positive_rate", sql`${table.rate} > 0`)
  ],
);
