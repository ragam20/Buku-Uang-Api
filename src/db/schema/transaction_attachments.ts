import { pgTable, timestamp, uuid, varchar } from "drizzle-orm/pg-core";
import { transaction } from "./transactions.js";
import { user } from "./users.js";

export const transactionAttachment = pgTable("transaction_attachments", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: varchar("name").notNull(),
  description: varchar("description", { length: 255 }),
  fileUrl: varchar("file_url"),

  userId: uuid("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  transactionId: uuid("transaction_id").notNull().references(() => transaction.id, { onDelete: "cascade" }),

  deletedAt: timestamp("deleted_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});
