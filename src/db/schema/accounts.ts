import { sql } from "drizzle-orm";
import { check, numeric, pgTable, timestamp, uuid, varchar } from "drizzle-orm/pg-core";
import { user } from "./users.js";
import { currency } from "./currencies.js";
import { accountType } from "./account_types.js";

export const account = pgTable("accounts", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: varchar("name", { length: 100 }).notNull(),
  initialBalance: numeric("initial_balance", { precision: 20, scale: 4 }).notNull(),
  currentBalance: numeric("current_balance", { precision: 20, scale: 4 }).notNull().default("0"),

  userId: uuid("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  account_type_id: uuid("account_type_id").references(() => accountType.id, { onDelete: "set null" }),
  currency_code: varchar("currency_code").notNull().references(() => currency.code),

  deletedAt: timestamp("deleted_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
},
  (table) => [
    check("accounts_initial_balance_non_negative", sql`${table.initialBalance} >= 0`)
  ]
);
