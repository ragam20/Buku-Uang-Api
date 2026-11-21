
import type { Database } from "../db/index.js";

export interface IBudgetRepository { }

export class BudgetRepository implements IBudgetRepository {
  constructor(private readonly db: Database) { }
}
