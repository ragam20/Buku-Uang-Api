import type { RequestHandler } from "express";
import { createBudgetSchema } from "../requests/budget.request.js";
import { successResponse } from "../responses/base.response.js";
import type { IBudgetService } from "../services/budget.service.js";

export class BudgetController {
  constructor(private readonly budgetService: IBudgetService) { }

  create: RequestHandler = async (req, res) => {
    const input = createBudgetSchema.parse(req.body);
    const created = await this.budgetService.create(res.locals.userId, input);
    res.status(201).json(successResponse(created));
  };
}
