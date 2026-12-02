import * as z from "zod";
import { categoryTypeEnum } from "../db/schema/category_types.js";

const categoryName = z.string().trim().min(1, "name can't be empty")
  .refine((name) => !name.includes("\0"), "name must not contain null characters");
const categoryTypeName = z.enum(categoryTypeEnum.enumValues);

export const createCategorySchema = z.strictObject({
  name: categoryName,
  parentId: z.uuid().optional(),
  type: categoryTypeName.optional(),
}).superRefine(({ parentId, type }, context) => {
  if (type !== undefined && parentId === undefined) {
    context.addIssue({ code: "custom", path: ["parentId"], message: "Choose a parent folder" });
  }
  if (parentId !== undefined && type === undefined) {
    context.addIssue({ code: "custom", path: ["type"], message: "Choose a category type" });
  }
});

export type CreateCategoryInput = z.infer<typeof createCategorySchema>;

export const listCategorySchema = z.object({
  type: categoryTypeName.optional(),
  search: z.string().trim()
    .refine((search) => !search.includes("\0"), "search must not contain null characters")
    .optional(),
  sortBy: z.enum(["asc", "desc"]).optional(),
});

export type ListCategoryInput = z.infer<typeof listCategorySchema>;

export const categoryIdSchema = z.object({ id: z.uuid() });

export const updateCategorySchema = z.strictObject({
  name: categoryName.optional(),
  type: categoryTypeName.optional(),
}).refine(({ name, type }) => name !== undefined || type !== undefined, {
  message: "Provide a name or category type",
});

export type UpdateCategoryInput = z.infer<typeof updateCategorySchema>;
