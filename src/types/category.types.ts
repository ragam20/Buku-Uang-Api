import type { category } from "../db/schema/categories.js";
import type { categoryTypeEnum } from "../db/schema/category_types.js";

export type Category = typeof category.$inferSelect;

export type CategoryTypeName = NonNullable<Category["categoryType"]>;

export type CategoryTypes = (typeof categoryTypeEnum.enumValues)[number];
