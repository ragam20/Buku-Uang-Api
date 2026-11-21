import { Router } from "express";
import type { TransactionController } from "../controllers/transaction.controller.js";

export class TransactionRoute {
  private path: string = "/transactions";
  private router: Router = Router();

  constructor(private readonly transactionController: TransactionController) {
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
