import { pgTable, timestamp, uuid, varchar } from "drizzle-orm/pg-core";
import { user } from "./users.js";

export const accountType = pgTable("account_types", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: varchar("name", { length: 25 }).notNull(),
  description: varchar("description", { length: 255 }),

  userId: uuid("user_id").notNull().references(() => user.id, {
    onDelete: "cascade",
  }),

  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});
