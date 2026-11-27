import { Router } from "express";
import type { UserController } from "../controllers/user.controller.js";
import { authenticate } from "../middlewares/auth.middleware.js";

export class UserRoute {
  private path: string = "/users";
  private router: Router = Router();
  private apiPath: string = "/api/users";
  private apiRouter: Router = Router();

  constructor(private readonly userController: UserController) {
    this.initializeRoute();
  }

  public getPath(): string {
    return this.path;
  }

  public getRouter(): Router {
    return this.router;
  }

  public getApiPath(): string {
    return this.apiPath;
  }

  public getApiRouter(): Router {
    return this.apiRouter;
  }

  private initializeRoute() {
    this.apiRouter.get("/me", authenticate, this.userController.getMe);
    this.apiRouter.post("/onboarding", authenticate, this.userController.onboarding);
    this.router.get("/setting", authenticate, this.userController.getSettings);
    this.router.post("/setting", authenticate, this.userController.createSettings);
    this.router.patch("/setting", authenticate, this.userController.updateSettings);
    this.router.post("/onboarding", authenticate, this.userController.onboarding);
  }
}
