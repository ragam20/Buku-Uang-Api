import { Router } from "express";
import type { AuthController } from "../controllers/auth.controller.js";

export class AuthRoute {
  private readonly path = "/auth";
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
    this.router.post("/register", this.authController.register);
    this.router.post("/login/username", this.authController.loginByUsername);
    this.router.post("/login/email", this.authController.loginByEmail);
    this.router.post("/request-otp", this.authController.requestOtp);
    this.router.post("/verify-otp", this.authController.verifyOtp);
  }
}
