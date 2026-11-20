import { pgTable, timestamp, uuid, varchar, type AnyPgColumn } from "drizzle-orm/pg-core";
import { categoryType } from "./category_types.js";
import { user } from "./users.js";

export const category = pgTable("categories", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: varchar("name").notNull(),

  parentId: uuid("parent_id").references((): AnyPgColumn => category.id, { onDelete: "cascade" }),
  categoryTypeId: uuid("category_type_id").notNull().references(() => categoryType.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),

  deletedAt: timestamp("deleted_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});
