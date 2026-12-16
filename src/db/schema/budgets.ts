import { sql } from "drizzle-orm";
import { check, date, numeric, pgEnum, pgTable, text, timestamp, uuid, varchar } from "drizzle-orm/pg-core";
import { user } from "./users.js";

export const budgetScopeEnum = pgEnum("budget_scope", ["overall", "category"]);
export const budgetPeriodTypeEnum = pgEnum("budget_period_type", ["weekly", "monthly", "yearly", "custom"]);

export const budget = pgTable("budgets", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => user.id),
  name: varchar("name").notNull(),
  description: text("description"),
  scope: budgetScopeEnum("scope").notNull(),
  amount: numeric("amount", { precision: 20, scale: 4 }).notNull(),
  currency: varchar("currency", { length: 3 }).notNull(),
  periodType: budgetPeriodTypeEnum("period_type").notNull(),
  startDate: date("start_date", { mode: "string" }).notNull(),
  endDate: date("end_date", { mode: "string" }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
},
  (table) => [
    check("budget_amount_positive", sql`${table.amount} > 0 AND ${table.amount} <> 'NaN'::numeric`),
  ]
);
