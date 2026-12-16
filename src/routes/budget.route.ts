import { Router } from "express";
import type { BudgetController } from "../controllers/budget.controller.js";
import { authenticate } from "../middlewares/auth.middleware.js";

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

  private initializeRoute() {
    this.router.post("/", authenticate, this.budgetController.create);
    this.router.get("/", authenticate, this.budgetController.list);
    this.router.get("/:id", authenticate, this.budgetController.findById);
    this.router.delete("/:id", authenticate, this.budgetController.delete);
  }
}
