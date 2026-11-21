
import type { IBudgetRepository } from "../repositories/budget.repository.js";

export interface IBudgetService { }

export class BudgetService implements IBudgetService {
  constructor(private readonly budgetRepo: IBudgetRepository) { }
}
