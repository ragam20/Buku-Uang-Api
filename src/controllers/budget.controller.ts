import type { RequestHandler } from "express";
import { budgetDetailQuerySchema, budgetIdSchema, createBudgetSchema, listBudgetSchema } from "../requests/budget.request.js";
import { successResponse } from "../responses/base.response.js";
import type { IBudgetService } from "../services/budget.service.js";
import { getPaginationMeta, parsePagination } from "../utils/http.utils.js";

export class BudgetController {
  constructor(private readonly budgetService: IBudgetService) { }

  create: RequestHandler = async (req, res) => {
    const input = createBudgetSchema.parse(req.body);
    const created = await this.budgetService.create(res.locals.userId, input);
    res.status(201).json(successResponse(created));
  };

  list: RequestHandler = async (req, res) => {
    const pagination = parsePagination(req.query, 5);
    const input = listBudgetSchema.parse(req.query);
    const { items, total } = await this.budgetService.list(res.locals.userId, pagination.limit, pagination.offset, input);
    res.status(200).json(successResponse(items, { pagination: getPaginationMeta(pagination, total) }));
  };

  findById: RequestHandler = async (req, res) => {
    const { id } = budgetIdSchema.parse(req.params);
    const { timezone } = budgetDetailQuerySchema.parse(req.query);
    const budget = await this.budgetService.findById(res.locals.userId, id, timezone);
    res.status(200).json(successResponse(budget));
  };

  delete: RequestHandler = async (req, res) => {
    const { id } = budgetIdSchema.parse(req.params);
    await this.budgetService.delete(res.locals.userId, id);
    res.status(200).json(successResponse(null));
  };
}
