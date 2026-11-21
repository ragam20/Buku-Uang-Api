import { Router } from "express";
import type { AccountController } from "../controllers/account.controller.js";

export class AccountRoute {
  private path: string = "/accounts";
  private router: Router = Router();

  constructor(private readonly accountController: AccountController) {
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
