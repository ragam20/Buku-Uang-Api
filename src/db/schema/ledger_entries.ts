import { numeric, pgTable, timestamp, uuid } from "drizzle-orm/pg-core";
import { account } from "./accounts.js";
import { transaction } from "./transactions.js";

export const ledgerEntries = pgTable("ledger_entries", {
  id: uuid("id").primaryKey().defaultRandom(),
  amount: numeric("amount").notNull().default("0"),

  accountId: uuid("account_id").notNull().references(() => account.id, { onDelete: "cascade" }),
  transactionId: uuid("transaction_id").notNull().references(() => transaction.id, { onDelete: "cascade" }),

  deletedAt: timestamp("deleted_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});
