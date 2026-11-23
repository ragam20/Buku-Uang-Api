
import { and, asc, eq, isNull, sql } from "drizzle-orm";
import type { Database } from "../db/index.js";
import { category, categoryType } from "../db/schema/index.js";
import type { Category, CategoryTypeName } from "../types/category.types.js";

type NewCategory = Pick<Category, "name" | "userId" | "parentId" | "categoryTypeId">;
type ListedCategory = Pick<Category, "id" | "name" | "parentId" | "categoryTypeId"> & {
  type: string | null;
};

export interface ICategoryRepository {
  findTypeId(type: CategoryTypeName): Promise<string | undefined>;
  create(input: NewCategory): Promise<Category | undefined>;
  list(userId: string): Promise<ListedCategory[]>;
}

export class CategoryRepository implements ICategoryRepository {
  constructor(private readonly db: Database) { }

  public async findTypeId(type: CategoryTypeName): Promise<string | undefined> {
    const [row] = await this.db.select({ id: categoryType.id })
      .from(categoryType)
      .where(and(eq(sql`lower(${categoryType.name})`, type), isNull(categoryType.deletedAt)))
      .orderBy(asc(categoryType.createdAt), asc(categoryType.id))
      .limit(1);
    return row?.id;
  }

  public async create(input: NewCategory): Promise<Category | undefined> {
    return this.db.transaction(async (tx) => {
      if (input.parentId !== null) {
        const [parent] = await tx.select({ id: category.id }).from(category)
          .where(and(
            eq(category.id, input.parentId),
            eq(category.userId, input.userId),
            isNull(category.parentId),
            isNull(category.categoryTypeId),
            isNull(category.deletedAt),
          ))
          .for("update");
        if (!parent) return undefined;
      }

      const [created] = await tx.insert(category).values(input).returning();
      return created;
    });
  }

  public async list(userId: string): Promise<ListedCategory[]> {
    return this.db.select({
      id: category.id,
      name: category.name,
      parentId: category.parentId,
      categoryTypeId: category.categoryTypeId,
      type: sql<string | null>`lower(${categoryType.name})`,
    })
      .from(category)
      .leftJoin(categoryType, eq(category.categoryTypeId, categoryType.id))
      .where(and(eq(category.userId, userId), isNull(category.deletedAt)))
      .orderBy(asc(category.name), asc(category.id));
  }
}
