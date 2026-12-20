
import { and, asc, desc, eq, exists, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { Database } from "../db/index.js";
import { category } from "../db/schema/index.js";
import type { ListCategoryInput } from "../requests/category.request.js";
import type { Category, CategoryTypeName, CategoryTypes } from "../types/category.types.js";
import { categoryTypeEnum } from "../db/schema/category_types.js";


type NewCategory = Pick<Category, "name" | "userId" | "parentId" | "categoryType">;
type CategoryChanges = { name?: string | undefined; categoryType?: CategoryTypeName };
type ListedCategory = Pick<Category, "id" | "name" | "parentId">;
type CategoryPage = {
  folders: ListedCategory[];
  children: (ListedCategory & { type: Category["categoryType"] })[];
  total: number;
};
type CategoryDeleteResult = "deleted" | "not-found" | "ownership-conflict";

export interface ICategoryRepository {
  create(input: NewCategory): Promise<Category | undefined>;
  list(userId: string, limit: number, offset: number, input?: ListCategoryInput): Promise<CategoryPage>;
  findById(userId: string, id: string): Promise<Category | undefined>;
  findByIdForShare(userId: string, id: string, executor: Pick<Database, "select">): Promise<Category | undefined>;
  update(userId: string, id: string, changes: CategoryChanges): Promise<Category | undefined>;
  delete(userId: string, id: string): Promise<CategoryDeleteResult>;
  getTypes(): CategoryTypes[];

}

export class CategoryRepository implements ICategoryRepository {
  constructor(private readonly db: Database) { }


  public getTypes(): CategoryTypes[] {
    return [...categoryTypeEnum.enumValues];
  }

  public async create(input: NewCategory): Promise<Category | undefined> {
    return this.db.transaction(async (tx) => {
      if (input.parentId !== null) {
        const [parent] = await tx.select({ id: category.id }).from(category)
          .where(and(
            eq(category.id, input.parentId),
            eq(category.userId, input.userId),
            isNull(category.parentId),
            isNull(category.categoryType),
            isNull(category.deletedAt),
          ))
          .for("update");
        if (!parent) return undefined;
      }

      const [created] = await tx.insert(category).values(input).returning();
      return created;
    });
  }

  public async list(
    userId: string,
    limit: number,
    offset: number,
    { search, sortBy = "asc", type }: ListCategoryInput = {},
  ): Promise<CategoryPage> {
    const fields = {
      id: category.id,
      name: category.name,
      parentId: category.parentId,
    };
    const active = and(eq(category.userId, userId), isNull(category.deletedAt));
    const normalizedName = sql`lower(${category.name})`;
    const nameOrder = sortBy === "desc" ? desc(normalizedName) : asc(normalizedName);
    const searchTerm = search ? sql`lower(${search})` : undefined;
    const nameMatches = searchTerm && sql<boolean>`strpos(${normalizedName}, ${searchTerm}) > 0`;
    const child = alias(category, "child");

    return this.db.transaction(async (tx) => {
      const childMatches = (searchTerm || type) && exists(tx.select({ id: child.id }).from(child).where(and(
        eq(child.parentId, category.id),
        eq(child.userId, userId),
        isNull(child.deletedAt),
        type === undefined ? isNotNull(child.categoryType) : eq(child.categoryType, type),
        searchTerm && or(nameMatches, sql`strpos(lower(${child.name}), ${searchTerm}) > 0`),
      )));
      const matchingFolders = and(
        active,
        isNull(category.parentId),
        isNull(category.categoryType),
        type === undefined ? or(nameMatches, childMatches) : childMatches,
      );
      const total = await tx.$count(category, matchingFolders);
      const folders = await tx.select({ ...fields, nameMatches: nameMatches ?? sql<boolean>`true` })
        .from(category)
        .where(matchingFolders)
        .orderBy(nameOrder, asc(category.id))
        .limit(limit)
        .offset(offset);
      if (folders.length === 0) return { folders, children: [], total };

      const matchingChildren = nameMatches && or(
        nameMatches,
        inArray(category.parentId, folders.filter((folder) => folder.nameMatches).map(({ id }) => id)),
      );
      const children = await tx.select({ ...fields, type: category.categoryType })
        .from(category)
        .where(and(
          active,
          inArray(category.parentId, folders.map(({ id }) => id)),
          type === undefined ? undefined : eq(category.categoryType, type),
          matchingChildren,
        ))
        .orderBy(nameOrder, asc(category.id));
      return { folders, children, total };
    }, { isolationLevel: "repeatable read", accessMode: "read only" });
  }

  public async findById(userId: string, id: string): Promise<Category | undefined> {
    const [row] = await this.db.select().from(category).where(activeCategory(userId, id));
    return row;
  }

  public async findByIdForShare(userId: string, id: string, executor: Pick<Database, "select">): Promise<Category | undefined> {
    const [row] = await executor.select().from(category).where(activeCategory(userId, id)).for("share");
    return row;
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
