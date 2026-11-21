
import type { ICategoryRepository } from "../repositories/category.repository.js";

export interface ICategoryService { }

export class CategoryService implements ICategoryService {
  constructor(private readonly categoryRepo: ICategoryRepository) { }
}
