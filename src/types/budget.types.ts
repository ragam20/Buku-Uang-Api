import type { budget } from "../db/schema/budgets.js";
import type { ListBudgetInput } from "../requests/budget.request.js";

export type Budget = typeof budget.$inferSelect;

export type NewBudget = Pick<Budget,
  "userId" | "name" | "description" | "scope" | "amount" | "currency" | "periodType" | "startDate" | "endDate"
>;

export type CreateBudgetResult = Budget | "unsupported-currency" | "invalid-categories" | "duplicate";

export const budgetStatuses = ["upcoming", "active", "completed"] as const;
export const budgetFinancialStatuses = ["on_track", "warning", "reached", "over_budget"] as const;

export type BudgetMetrics = {
  status: typeof budgetStatuses[number];
  financialStatus: typeof budgetFinancialStatuses[number];
  spentAmount: string;
  remainingAmount: string;
  usagePercentage: string;
  daysRemaining: number;
  dailyRemainingAllowance: string | null;
  calculationComplete: boolean;
};

export type BudgetFilters = Omit<ListBudgetInput, "timezone">;

export type BudgetWithMetrics = Omit<Budget, "userId"> & BudgetMetrics & { categoryIds: string[] };

export type BudgetPage = {
  items: BudgetWithMetrics[];
  total: number;
};
