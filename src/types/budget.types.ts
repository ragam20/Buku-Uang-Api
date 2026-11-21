import type { budget } from "../db/schema/budgets.js";

export type Budget = typeof budget.$inferSelect;

