import { Router } from "express";
import type { UserController } from "../controllers/user.controller.js";

export class UserRoute {
  private path: string = "/users";
  private router: Router = Router();

  constructor(private readonly userController: UserController) {
    this.initializeRoute();
  }

  public getPath(): string {
    return this.path;
  }

  public getRouter(): Router {
    return this.router;
  }

  private initializeRoute() {

  }
}
