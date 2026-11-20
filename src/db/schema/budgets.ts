import { sql } from "drizzle-orm";
import { boolean, check, date, numeric, pgTable, timestamp, uuid } from "drizzle-orm/pg-core";

export const budget = pgTable("budgets", {
  id: uuid("id").primaryKey().defaultRandom(),
  startDate: date("start_date", { mode: "string" }).notNull(),
  endDate: date("end_date", { mode: "string" }).notNull(),
  status: boolean("status").default(false),
  limit: numeric("limit", { precision: 20, scale: 4 }).notNull(),
  current: numeric("current", { precision: 20, scale: 4 }).notNull(),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
},
  (table) => [
    check("budget_limit_must_greater_than_zero", sql`${table.limit} > 0`)
  ]
);
