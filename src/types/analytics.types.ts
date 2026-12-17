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
