import type { ICategoryService } from "../services/category.service.js";

export class CategoryController {
  constructor(private readonly categoryService: ICategoryService) { }
}
