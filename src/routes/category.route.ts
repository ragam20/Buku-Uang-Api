import { Router } from "express";
import type { CategoryController } from "../controllers/category.controller.js";
import { authenticate } from "../middlewares/auth.middleware.js";

export class CategoryRoute {
  private path: string = "/categories";
  private router: Router = Router();

  constructor(private readonly categoryController: CategoryController) {
    this.initializeRoute();
  }

  public getPath(): string {
    return this.path;
  }

  public getRouter(): Router {
    return this.router;
  }

  private initializeRoute() {
    this.router.post("/", authenticate, this.categoryController.create);
    this.router.get("/", authenticate, this.categoryController.list);
    this.router.patch("/:id", authenticate, this.categoryController.update);
    this.router.delete("/:id", authenticate, this.categoryController.delete);
    this.router.get("/types", authenticate, this.categoryController.getTypes);
  }
}
