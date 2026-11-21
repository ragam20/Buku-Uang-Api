import type { IBudgetService } from "../services/budget.service.js";

export class BudgetController {
  constructor(private readonly budgetService: IBudgetService) { }
}
