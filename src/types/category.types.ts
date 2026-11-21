import type { category } from "../db/schema/categories.js";

export type Category = typeof category.$inferSelect;

