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

  private initializeRoute() {
    this.router.post("/", this.transactionController.create);
    this.router.get("/", this.transactionController.list);
    this.router.get("/:id", this.transactionController.getById);
    this.router.delete("/:id", this.transactionController.delete);
    this.router.patch("/:id", this.transactionController.update);
  }
}
