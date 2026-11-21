
import type { Database } from "../db/index.js";

export interface ICategoryRepository { }

export class CategoryRepository implements ICategoryRepository {
  constructor(private readonly db: Database) { }
}
