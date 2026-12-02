import type { CategoryTypeName } from "../types/category.types.js";

export interface CategoryResponse {
  id: string;
  name: string;
  parentId: string | null;
  type?: CategoryTypeName;
}

export interface CategoryFolderResponse extends CategoryResponse {
  children: CategoryResponse[];
}

export type CategoryTypesResponse = {
  value: string;
  label: string;
};
