import type { category } from "../db/schema/categories.js";

export type Category = typeof category.$inferSelect;

export type CategoryTypeName = NonNullable<Category["categoryType"]>;

export interface CategoryResponse {
  id: string;
  name: string;
  parentId: string | null;
  type?: CategoryTypeName;
}

export interface CategoryFolderResponse extends CategoryResponse {
  children: CategoryResponse[];
}

