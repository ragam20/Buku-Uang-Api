import { alias, check, date, index, numeric, pgTable, timestamp, uuid, varchar, type AnyPgColumn } from "drizzle-orm/pg-core";
import { user } from "./users.js";
import { transactionTypeEnum } from "./transaction_types.js";
import { account } from "./accounts.js";
import { category } from "./categories.js";
import { sql } from "drizzle-orm";

export const transaction = pgTable("transactions", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: varchar("name", { length: 100 }).notNull(),
  description: varchar("description", { length: 255 }),
  amount: numeric("amount", { precision: 21, scale: 4 }).notNull(),

  // snapshot of the rate actually applied
  appliedExchangeRate: numeric("applied_exchange_rate", { precision: 33, scale: 18 }),

  destinationAmount: numeric("destination_amount", { precision: 20, scale: 4 }),
  transactionDate: date("transaction_date", { mode: "string" }).notNull(),

  userId: uuid("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  type: transactionTypeEnum("type").notNull(),
  categoryId: uuid("category_id").references(() => category.id),

  // Transactions affecting one account
  accountId: uuid("account_id").references(() => account.id),

  // for Transfer
  sourceAccountId: uuid("source_account_id").references(() => account.id),
  destinationAccountId: uuid("destination_account_id").references(() => account.id),
  relatedTransferId: uuid("related_transfer_id").references((): AnyPgColumn => transaction.id, { onDelete: "cascade" }),

  deletedAt: timestamp("deleted_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
},
  (table) => [
    check("transaction_amount_positive", sql`${table.amount} > 0`),
    check(
      "transactions_category_required",
      sql`${table.categoryId} IS NOT NULL OR ${table.type} IN ('balance_adjustment', 'transfer')`,
    ),
    check("transaction_destination_amount_positive", sql`${table.destinationAmount} IS NULL OR ${table.destinationAmount} > 0`),
    check(
      "transactions_different_accounts",
      sql`${table.sourceAccountId} IS NULL
        OR ${table.destinationAccountId} IS NULL
        OR ${table.sourceAccountId} <> ${table.destinationAccountId}`,
    ),
    check(
      "transactions_exchange_rate_positive",
      sql`${table.appliedExchangeRate} IS NULL
    OR ${table.appliedExchangeRate} > 0`,
    ),
    check(
      "transactions_no_self_reference",
      sql`${table.relatedTransferId} IS NULL
    OR ${table.relatedTransferId} <> ${table.id}`,
    ),
    index("transactions_related_transfer_idx")
      .on(table.relatedTransferId),
    index("transactions_user_date_idx")
      .on(table.userId, table.transactionDate),
  ]
);

export const sourceAccount = alias(account, "source_account");
export const destinationAccount = alias(account, "destination_account");
