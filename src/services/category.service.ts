import { HttpException } from "../exceptions/http.execption.js";
import type { ICategoryRepository } from "../repositories/category.repository.js";
import type { CreateCategoryInput, ListCategoryInput, UpdateCategoryInput } from "../requests/category.request.js";
import type { CategoryFolderResponse, CategoryResponse, CategoryTypesResponse } from "../responses/category.response.js";
import type { CategoryTypeName, CategoryTypes } from "../types/category.types.js";

export interface ICategoryService {
  create(userId: string, input: CreateCategoryInput): Promise<CategoryResponse>;
  list(userId: string, limit: number, offset: number, input?: ListCategoryInput): Promise<{ items: CategoryFolderResponse[]; total: number }>;
  update(userId: string, id: string, input: UpdateCategoryInput): Promise<CategoryResponse>;
  delete(userId: string, id: string): Promise<void>;
  getTypes(): CategoryTypesResponse[]
}

export class CategoryService implements ICategoryService {
  constructor(private readonly categoryRepo: ICategoryRepository) { }

  public getTypes(): CategoryTypesResponse[] {
    return this.categoryRepo.getTypes().map((v) => ({
      label: v.charAt(0).toUpperCase() + v.slice(1),
      value: v
    }));
  }

  public async create(userId: string, input: CreateCategoryInput): Promise<CategoryResponse> {
    const created = await this.categoryRepo.create({
      userId,
      name: input.name,
      parentId: input.parentId ?? null,
      categoryType: input.type ?? null,
    });
    if (!created) throw new HttpException(404, "Folder not found");

    return toCategoryResponse(created, created.categoryType);
  }

  public async list(userId: string, limit: number, offset: number, input?: ListCategoryInput): Promise<{ items: CategoryFolderResponse[]; total: number }> {
    const { folders, children, total } = await this.categoryRepo.list(userId, limit, offset, input);
    const items = new Map<string, CategoryFolderResponse>();

    for (const folder of folders) {
      items.set(folder.id, { ...toCategoryResponse(folder), children: [] });
    }

    for (const category of children) {
      if (category.parentId === null) continue;

      const child = toCategoryResponse(category, category.type);
      if (child.type) items.get(category.parentId)?.children.push(child);
    }

    return { items: Array.from(items.values()), total };
  }

  public async update(userId: string, id: string, { name, type }: UpdateCategoryInput): Promise<CategoryResponse> {
    if (type !== undefined) {
      const existing = await this.categoryRepo.findById(userId, id);
      if (!existing) throw new HttpException(404, "Category not found");
      if (existing.parentId === null || existing.categoryType === null) {
        throw new HttpException(400, "Only categories inside folders support type updates");
      }
    }

    const updated = await this.categoryRepo.update(userId, id, {
      name,
      ...(type === undefined ? {} : { categoryType: type }),
    });
    if (!updated) throw new HttpException(404, "Category not found");

    return toCategoryResponse(updated, updated.categoryType);
  }

  public async delete(userId: string, id: string): Promise<void> {
    const result = await this.categoryRepo.delete(userId, id);
    if (result === "not-found") {
      throw new HttpException(404, "Category not found");
    }
    if (result === "ownership-conflict") {
      throw new HttpException(409, "Category has a conflicting relationship");
    }
  }

}

function toCategoryResponse(
  { id, name, parentId }: Pick<CategoryResponse, "id" | "name" | "parentId">,
  type?: CategoryTypeName | null,
): CategoryResponse {
  return { id, name, parentId, ...(type == null ? {} : { type }) };
}
