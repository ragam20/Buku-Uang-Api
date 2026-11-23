import type { RequestHandler } from "express";
import { createCategorySchema } from "../requests/category.request.js";
import { successResponse } from "../responses/base.response.js";
import type { ICategoryService } from "../services/category.service.js";

export class CategoryController {
  constructor(private readonly categoryService: ICategoryService) { }

  create: RequestHandler = async (req, res) => {
    const input = createCategorySchema.parse(req.body);
    const created = await this.categoryService.create(res.locals.userId, input);
    res.status(201).json(successResponse(created));
  };
}
