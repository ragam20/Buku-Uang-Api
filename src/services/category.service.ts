import { HttpException } from "../exceptions/http.execption.js";
import type { ICategoryRepository } from "../repositories/category.repository.js";
import type { CreateCategoryInput } from "../requests/category.request.js";
import type { Category, CategoryResponse, CategoryTypeName } from "../types/category.types.js";

export interface ICategoryService {
  create(userId: string, input: CreateCategoryInput): Promise<CategoryResponse>;
}

export class CategoryService implements ICategoryService {
  constructor(private readonly categoryRepo: ICategoryRepository) { }

  public async create(userId: string, input: CreateCategoryInput): Promise<CategoryResponse> {
    const categoryTypeId = input.type === undefined ? null : await this.getTypeId(input.type);
    const created = await this.categoryRepo.create({
      userId,
      name: input.name,
      parentId: input.parentId ?? null,
      categoryTypeId,
    });
    if (!created) throw new HttpException(404, "Folder not found");

    return toCategoryResponse(created, input.type);
  }

  private async getTypeId(type: CategoryTypeName): Promise<string> {
    const id = await this.categoryRepo.findTypeId(type);
    if (!id) throw new HttpException(503, "Category type is unavailable");
    return id;
  }
}

function toCategoryResponse({ id, name, parentId }: Category, type?: CategoryTypeName): CategoryResponse {
  return { id, name, parentId, ...(type === undefined ? {} : { type }) };
}
