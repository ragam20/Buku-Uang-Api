import type { Request, RequestHandler, Response } from "express";
import type { IAnalyticsService } from "../services/analytics.service.js";
import { categoryBreakdownQuery, incomeExpenseSchema } from "../requests/analytics.request.js";
import { successResponse } from "../responses/base.response.js";

export class AnalyticsController {

  constructor(private readonly analyticsService: IAnalyticsService) { }

  getIncomeExpenseTrend: RequestHandler = async (req: Request, res: Response) => {
    const { start, end } = incomeExpenseSchema.parse(req.query);
    const result = await this.analyticsService.getIncomeExpenseTrend({ userId: res.locals.userId, start, end });
    res.status(200).json(successResponse(result));
  }

  getCategoryBreakdown: RequestHandler = async (req: Request, res: Response) => {
    const { type, start, end } = categoryBreakdownQuery.parse(req.query);
    const result = await this.analyticsService.getCategoryBreakdown({ userId: res.locals.userId, type, start, end });
    res.status(200).json(successResponse(result));
  }
}
