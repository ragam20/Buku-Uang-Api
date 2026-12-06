import { Router } from "express";
import type { LedgerEntryController } from "../controllers/ledger-entry.controller.js";
import { authenticate } from "../middlewares/auth.middleware.js";

export class LedgerEntryRoute {
  private path: string = "/ledger-entries";
  private router: Router = Router();

  constructor(ledgerEntryController: LedgerEntryController) {
    this.router.get("/", authenticate, ledgerEntryController.list);
  }

  public getPath(): string {
    return this.path;
  }

  public getRouter(): Router {
    return this.router;
  }
}
