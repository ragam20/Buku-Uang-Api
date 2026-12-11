import type { Budget } from "../types/budget.types.js";

export type CreateBudgetResponse = Pick<Budget,
  "id" | "name" | "description" | "scope" | "amount" | "currency" | "periodType" | "startDate" | "endDate"
> & {
  categoryIds: string[];
  createdAt: string;
  updatedAt: string;
};
