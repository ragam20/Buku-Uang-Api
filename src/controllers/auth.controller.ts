import type { NextFunction, Request, Response } from "express";
import type { IAuthService } from "../services/auth.service.js";
import * as authRequest from "../requests/index.js";
import { successResponse } from "../responses/base.response.js";

export class AuthController {
  constructor(private readonly authService: IAuthService) { }

  register = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const request = authRequest.registerSchema.parse(req.body);

      const registration = await this.authService.register(request);
      res.status(201).json(successResponse(registration));
    } catch (error) {
      next(error);
    }
  };
}
