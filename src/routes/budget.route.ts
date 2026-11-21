import { Router } from "express";
import type { BudgetController } from "../controllers/budget.controller.js";

export class BudgetRoute {
  private path: string = "/budgets";
  private router: Router = Router();

  constructor(private readonly budgetController: BudgetController) {
    this.initializeRoute();
  }

  public getPath(): string {
    return this.path;
  }

  public getRouter(): Router {
    return this.router;
  }

  private initializeRoute() { }
}
