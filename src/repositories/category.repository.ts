
import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import type { Database } from "../db/index.js";
import { category, categoryType } from "../db/schema/index.js";
import type { Category, CategoryTypeName } from "../types/category.types.js";

type NewCategory = Pick<Category, "name" | "userId" | "parentId" | "categoryTypeId">;
type CategoryChanges = { name?: string | undefined; categoryTypeId?: string };
type ListedCategory = Pick<Category, "id" | "name" | "parentId">;
type CategoryPage = {
  folders: ListedCategory[];
  children: (ListedCategory & { type: string | null })[];
  total: number;
};
type CategoryDeleteResult = "deleted" | "not-found" | "ownership-conflict";

export interface ICategoryRepository {
  findTypeId(type: CategoryTypeName): Promise<string | undefined>;
  create(input: NewCategory): Promise<Category | undefined>;
  list(userId: string, limit: number, offset: number): Promise<CategoryPage>;
  findById(userId: string, id: string): Promise<Category | undefined>;
  findTypeName(id: string): Promise<string | undefined>;
  update(userId: string, id: string, changes: CategoryChanges): Promise<Category | undefined>;
  delete(userId: string, id: string): Promise<CategoryDeleteResult>;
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

  public async list(userId: string, limit: number, offset: number): Promise<CategoryPage> {
    const fields = {
      id: category.id,
      name: category.name,
      parentId: category.parentId,
    };
    const active = and(eq(category.userId, userId), isNull(category.deletedAt));
    const activeFolders = and(active, isNull(category.parentId), isNull(category.categoryTypeId));

    return this.db.transaction(async (tx) => {
      const total = await tx.$count(category, activeFolders);
      const folders = await tx.select(fields)
        .from(category)
        .where(activeFolders)
        .orderBy(asc(category.name), asc(category.id))
        .limit(limit)
        .offset(offset);
      if (folders.length === 0) return { folders, children: [], total };

      const children = await tx.select({ ...fields, type: sql<string | null>`lower(${categoryType.name})` })
        .from(category)
        .leftJoin(categoryType, eq(category.categoryTypeId, categoryType.id))
        .where(and(active, inArray(category.parentId, folders.map(({ id }) => id))))
        .orderBy(asc(category.name), asc(category.id));
      return { folders, children, total };
    }, { isolationLevel: "repeatable read", accessMode: "read only" });
  }

  public async findById(userId: string, id: string): Promise<Category | undefined> {
    const [row] = await this.db.select().from(category).where(activeCategory(userId, id));
    return row;
  }

  public async findTypeName(id: string): Promise<string | undefined> {
    const [row] = await this.db.select({ name: sql<string>`lower(${categoryType.name})` })
      .from(categoryType).where(eq(categoryType.id, id));
    return row?.name;
  }

  public async update(userId: string, id: string, changes: CategoryChanges): Promise<Category | undefined> {
    const [updated] = await this.db.update(category).set(changes)
      .where(activeCategory(userId, id)).returning();
    return updated;
  }

  public async delete(userId: string, id: string): Promise<CategoryDeleteResult> {
    return this.db.transaction(async (tx) => {
      // Child creation takes the same lock on its folder before inserting.
      const [target] = await tx.select({ id: category.id })
        .from(category).where(activeCategory(userId, id)).for("update");
      if (!target) return "not-found";

      // The foreign key cascade also follows legacy parent links across users.
      const conflict = await tx.execute(sql`
        WITH RECURSIVE subtree (id, user_id) AS (
          SELECT ${category.id}, ${category.userId}
          FROM ${category}
          WHERE ${category.id} = ${target.id}
          UNION
          SELECT ${category.id}, ${category.userId}
          FROM ${category}
          INNER JOIN subtree ON ${category.parentId} = subtree.id
        )
        SELECT id FROM subtree WHERE user_id <> ${userId} LIMIT 1
      `);
      if (conflict.rows.length > 0) return "ownership-conflict";

      await tx.delete(category).where(activeCategory(userId, target.id));
      return "deleted";
    });
  }
}

function activeCategory(userId: string, id: string) {
  return and(eq(category.id, id), eq(category.userId, userId), isNull(category.deletedAt));
}
