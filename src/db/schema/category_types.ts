import { pgEnum } from "drizzle-orm/pg-core";

export const categoryTypeEnum = pgEnum("category_types_enum", ["expense", "income"]);
