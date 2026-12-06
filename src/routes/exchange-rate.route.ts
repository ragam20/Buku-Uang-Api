import { Router } from "express";
import type { ExchangeRateController } from "../controllers/exchange-rate.controller.js";
import { authenticate } from "../middlewares/auth.middleware.js";

export class ExchangeRateRoute {
  private path: string = "/exchange-rates";
  private router: Router = Router();

  constructor(exchangeRateController: ExchangeRateController) {
    this.router.get("/", authenticate, exchangeRateController.getCurrentRate);
  }

  public getPath(): string {
    return this.path;
  }

  public getRouter(): Router {
    return this.router;
  }
}
