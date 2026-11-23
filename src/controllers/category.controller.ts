import type { RequestHandler } from "express";
import { categoryIdSchema, createCategorySchema, updateCategorySchema } from "../requests/category.request.js";
import { successResponse } from "../responses/base.response.js";
import type { ICategoryService } from "../services/category.service.js";

export class CategoryController {
  constructor(private readonly categoryService: ICategoryService) { }

  create: RequestHandler = async (req, res) => {
    const input = createCategorySchema.parse(req.body);
    const created = await this.categoryService.create(res.locals.userId, input);
    res.status(201).json(successResponse(created));
  };

  list: RequestHandler = async (_req, res) => {
    const categories = await this.categoryService.list(res.locals.userId);
    res.status(200).json(successResponse(categories));
  };

  update: RequestHandler = async (req, res) => {
    const { id } = categoryIdSchema.parse(req.params);
    const input = updateCategorySchema.parse(req.body);
    const updated = await this.categoryService.update(res.locals.userId, id, input);
    res.status(200).json(successResponse(updated));
  };

  delete: RequestHandler = async (req, res) => {
    const { id } = categoryIdSchema.parse(req.params);
    await this.categoryService.delete(res.locals.userId, id);
    res.status(200).json(successResponse(null));
  };
}
