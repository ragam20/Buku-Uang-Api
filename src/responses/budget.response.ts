import type { Budget, BudgetMetrics } from "../types/budget.types.js";

export type CreateBudgetResponse = Pick<Budget,
  "id" | "name" | "description" | "scope" | "amount" | "currency" | "periodType" | "startDate" | "endDate"
> & {
  categoryIds: string[];
  createdAt: string;
  updatedAt: string;
};

export type ListBudgetResponse = CreateBudgetResponse & BudgetMetrics;
export type BudgetDetailResponse = ListBudgetResponse;
