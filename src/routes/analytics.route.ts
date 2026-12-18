import { Router } from "express";
import type { AnalyticsController } from "../controllers/analytics.controller.js";
import { authenticate } from "../middlewares/auth.middleware.js";

export class AnalyticsRoute {
  private path: string = "/analytics";
  private router: Router = Router();

  constructor(private readonly analyticsController: AnalyticsController) {
    this.initializeRoute();
  }

  public getPath(): string {
    return this.path;
  }

  public getRouter(): Router {
    return this.router;
  }

  private initializeRoute() {
    this.router.get("/income-expense", authenticate, this.analyticsController.getIncomeExpenseTrend);
    this.router.get("/category-breakdown", authenticate, this.analyticsController.getCategoryBreakdown);
  }
}
