import { pgTable, primaryKey, uuid } from "drizzle-orm/pg-core";
import { budget } from "./budgets.js";
import { category } from "./categories.js";

export const budgetCategory = pgTable("budget_categories", {
  budgetId: uuid("budget_id").notNull().references(() => budget.id, { onDelete: "cascade" }),
  categoryId: uuid("category_id").notNull().references(() => category.id, { onDelete: "cascade" }),
},
  (table) => [
    primaryKey({ name: "budget_categories_pkey", columns: [table.budgetId, table.categoryId] }),
  ],
);
