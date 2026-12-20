import { isNull } from "drizzle-orm";
import { pgTable, timestamp, uniqueIndex, uuid, varchar } from "drizzle-orm/pg-core";
import { currency } from "./currencies.js";
import { user } from "./users.js";

export const userSettings = pgTable("user_settings", {
  id: uuid("id").primaryKey().defaultRandom(),

  userId: uuid("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  baseCurrency: varchar("base_currency").notNull().references(() => currency.code),

  deletedAt: timestamp("deleted_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
},
  (table) => [
    uniqueIndex("user_settings_user_id_unique").on(table.userId).where(isNull(table.deletedAt)),
  ],
);
