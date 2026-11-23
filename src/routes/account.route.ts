import { Router } from "express";
import type { AccountController } from "../controllers/account.controller.js";
import { authenticate } from "../middlewares/auth.middleware.js";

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

  private initializeRoute() {
    this.router.post("/", authenticate, this.accountController.create);
    this.router.get("/", authenticate, this.accountController.list);
    this.router.get("/:id", authenticate, this.accountController.findById);
    this.router.patch("/:id", authenticate, this.accountController.update);
    this.router.delete("/:id", authenticate, this.accountController.delete);
  }
}
