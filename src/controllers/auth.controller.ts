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

  loginByUsername = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const request = authRequest.loginByUsernameSchema.parse(req.body);
      const login = await this.authService.loginByUsername(request);
      res.status(200).json(successResponse(login));
    } catch (error) {
      next(error);
    }
  };

  loginByEmail = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const request = authRequest.loginByEmailSchema.parse(req.body);
      const login = await this.authService.loginByEmail(request);
      res.status(200).json(successResponse(login));
    } catch (error) {
      next(error);
    }
  };

  requestOtp = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const request = authRequest.requestOtpSchema.parse(req.body);
      const challenge = await this.authService.requestOtp(request);
      res.status(201).json(successResponse(challenge));
    } catch (error) {
      next(error);
    }
  };

  verifyOtp = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const request = authRequest.verifyOtpSchema.parse(req.body);
      const verification = await this.authService.verifyOtp(request);
      res.status(200).json(successResponse(verification));
    } catch (error) {
      next(error);
    }
  };
}
