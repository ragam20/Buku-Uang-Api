import { Router } from "express";
import type { TransactionController } from "../controllers/transaction.controller.js";
import { authenticate } from "../middlewares/auth.middleware.js";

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

  private initializeRoute() {
    this.router.post("/", authenticate, this.transactionController.create);
    this.router.get("/", authenticate, this.transactionController.list);
    this.router.get("/summary", authenticate, this.transactionController.summary);
    this.router.get("/:id", authenticate, this.transactionController.getById);
    this.router.delete("/:id", authenticate, this.transactionController.delete);
    this.router.patch("/:id", authenticate, this.transactionController.update);
  }
}
