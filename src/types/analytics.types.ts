import type { z } from "zod";
import type { categoryBreakdownQuery } from "../requests/analytics.request.js";

export type GetIncomeExpenseTrendInput = {
  userId: string;
  start: string;
  end: string;
}

export type GetIncomeExpenseTrendResult = {
  start: string;
  income: string;
  expense: string;
}

export type DailyIncomeExpense = GetIncomeExpenseTrendResult & {
  missingSourceCurrency: string | null;
};

export type GetCategoryBreakdownInput = {
  userId: string;
  type: z.infer<typeof categoryBreakdownQuery>["type"];
  start: string;
  end: string;
}

export type CategoryBreakdownIncomeExpense = {
  id: string;
  name: string;
  amount: string;
};

export type TransactionExpenseIncomeAndCategory = CategoryBreakdownIncomeExpense & {
  missingSourceCurrency: string | null;
};

export type CategoryBreakdownResult = {
  currency: string;
  categories: CategoryBreakdownIncomeExpense[];
};
