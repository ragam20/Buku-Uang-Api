import { Router } from "express";
import type { AuthController } from "../controllers/auth.controller.js";
import { noStore } from "../middlewares/nostore.middleware.js"

export class AuthRoute {
  private readonly path = "/api/auth";
  private readonly router = Router();

  constructor(private readonly authController: AuthController) {
    this.initRoute();
  }

  public getPath(): string {
    return this.path;
  }

  public getRouter(): Router {
    return this.router;
  }

  private initRoute() {
    this.router.use(noStore)

    this.router.post("/register", this.authController.register);
    this.router.post("/login/username", this.authController.loginByUsername);
    this.router.post("/login/email", this.authController.loginByEmail);
    this.router.post("/login/google", this.authController.loginByGoogle);
    this.router.post("/request-otp", this.authController.requestOtp);
    this.router.post("/verify-otp", this.authController.verifyOtp);
    this.router.post("/refresh", this.authController.refreshToken);
    this.router.post("/logout", this.authController.revokeSession);
  }
}
