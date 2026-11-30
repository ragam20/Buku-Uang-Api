import type { CategoryTypeName } from "../types/category.types.js";

export const defaultCategoryFolders = [
  { name: "Needs", type: "expense", children: ["Groceries", "Rent", "Utilities"] },
  { name: "Education", type: "expense", children: ["Tuition", "Books", "Courses"] },
  { name: "Work", type: "income", children: ["Salary", "Freelance", "Bonus"] },
] satisfies { name: string; type: CategoryTypeName; children: string[] }[];
