import { HttpException } from "../exceptions/http.execption.js";
import type { IAnalyticsRepository } from "../repositories/analytics.repository.js";
import type { GetCategoryBreakdownInput, CategoryBreakdownResult, GetIncomeExpenseTrendInput, GetIncomeExpenseTrendResult } from "../types/analytics.types.js";
import type { IUserService } from "./user.service.js";

export interface IAnalyticsService {
  getIncomeExpenseTrend: (input: GetIncomeExpenseTrendInput) => Promise<GetIncomeExpenseTrendResult[]>;
  getCategoryBreakdown: (input: GetCategoryBreakdownInput) => Promise<CategoryBreakdownResult>;
}

export class AnalyticsService implements IAnalyticsService {
  constructor(
    private readonly analyticsRepo: IAnalyticsRepository,
    private readonly userService: IUserService,
  ) { }

  getIncomeExpenseTrend = async ({ userId, start, end }: GetIncomeExpenseTrendInput): Promise<GetIncomeExpenseTrendResult[]> => {
    const { baseCurrency } = await this.userService.getSettings(userId);
    const days = await this.analyticsRepo.findDailyIncomeExpense(userId, start, end, baseCurrency);
    return days.map(({ start: date, missingSourceCurrency, income, expense }) => {
      if (missingSourceCurrency !== null) {
        throw new HttpException(503, `Historical exchange rate unavailable for ${missingSourceCurrency} to ${baseCurrency} on ${date}`);
      }
      return { start: date, income, expense };
    });
  }

  getCategoryBreakdown = async ({ userId, start, end, type }: GetCategoryBreakdownInput): Promise<CategoryBreakdownResult> => {
    const { baseCurrency } = await this.userService.getSettings(userId);
    const rows = await this.analyticsRepo.findCategoryBreakdown(userId, start, end, type, baseCurrency);
    const categories = rows.map(({ id, name, amount, missingSourceCurrency }) => {
      if (missingSourceCurrency !== null) {
        throw new HttpException(503, `Historical exchange rate unavailable for ${missingSourceCurrency} to ${baseCurrency}`);
      }
      return { id, name, amount };
    });
    return { currency: baseCurrency, categories };
  }
}
