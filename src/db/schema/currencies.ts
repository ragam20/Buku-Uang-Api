import { integer, pgTable, timestamp, uuid, varchar } from "drizzle-orm/pg-core";

export const currency = pgTable("currencies", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: varchar("name", { length: 30 }).notNull(),
  code: varchar("code", { length: 5 }).unique(),
  symbol: varchar("symbol", { length: 10 }),
  decimalPlaces: integer("decimal_places"),

  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});
