import { HttpException } from "../exceptions/http.execption.js";
import type { ICategoryRepository } from "../repositories/category.repository.js";
import type { CreateCategoryInput, UpdateCategoryInput } from "../requests/category.request.js";
import type { CategoryFolderResponse, CategoryResponse, CategoryTypeName } from "../types/category.types.js";

export interface ICategoryService {
  create(userId: string, input: CreateCategoryInput): Promise<CategoryResponse>;
  list(userId: string): Promise<CategoryFolderResponse[]>;
  update(userId: string, id: string, input: UpdateCategoryInput): Promise<CategoryResponse>;
  delete(userId: string, id: string): Promise<void>;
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

  public async list(userId: string): Promise<CategoryFolderResponse[]> {
    const categories = await this.categoryRepo.list(userId);
    const folders = new Map<string, CategoryFolderResponse>();

    for (const category of categories) {
      if (category.parentId === null && category.categoryTypeId === null) {
        folders.set(category.id, { ...toCategoryResponse(category), children: [] });
      }
    }

    for (const category of categories) {
      if (category.parentId === null) continue;

      const child = toCategoryResponse(category, category.type);
      if (child.type) folders.get(category.parentId)?.children.push(child);
    }

    return Array.from(folders.values());
  }

  public async update(userId: string, id: string, { name, type }: UpdateCategoryInput): Promise<CategoryResponse> {
    let categoryTypeId: string | undefined;
    if (type !== undefined) {
      const existing = await this.categoryRepo.findById(userId, id);
      if (!existing) throw new HttpException(404, "Category not found");
      if (existing.parentId === null || existing.categoryTypeId === null) {
        throw new HttpException(400, "Only categories inside folders support type updates");
      }

      categoryTypeId = await this.getTypeId(type);
    }

    const updated = await this.categoryRepo.update(userId, id, {
      name,
      ...(categoryTypeId === undefined ? {} : { categoryTypeId }),
    });
    if (!updated) throw new HttpException(404, "Category not found");

    const updatedType = type ?? (updated.categoryTypeId === null
      ? undefined
      : await this.categoryRepo.findTypeName(updated.categoryTypeId));
    return toCategoryResponse(updated, updatedType);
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

  private async getTypeId(type: CategoryTypeName): Promise<string> {
    const id = await this.categoryRepo.findTypeId(type);
    if (!id) throw new HttpException(503, "Category type is unavailable");
    return id;
  }
}

function toCategoryResponse(
  { id, name, parentId }: Pick<CategoryResponse, "id" | "name" | "parentId">,
  type?: string | null,
): CategoryResponse {
  return { id, name, parentId, ...(type === "income" || type === "expense" ? { type } : {}) };
}
