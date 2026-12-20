import type { Request, RequestHandler, Response } from "express";
import type { IUserService } from "../services/user.service.js";
import { successResponse } from "../responses/base.response.js";
import { createUserSettingsSchema, onboardingSchema, updateProfileSchema } from "../requests/user.request.js";
import { HttpException } from "../exceptions/http.execption.js";

export class UserController {
  constructor(private readonly userService: IUserService) { }

  getMe: RequestHandler = async (_req, res) => {
    const profile = await this.userService.getProfile(res.locals.userId);
    res.status(200).json(successResponse(profile));
  };

  updateProfile: RequestHandler = async (req, res) => {
    const input = updateProfileSchema.parse(req.body);
    const profile = await this.userService.updateProfile(res.locals.userId, input);
    res.status(200).json(successResponse(profile));
  };

  getSettings: RequestHandler = async (_req, res) => {
    const settings = await this.userService.getSettings(res.locals.userId);
    res.status(200).json(successResponse(settings));
  };

  createSettings: RequestHandler = async (req, res) => {
    const input = createUserSettingsSchema.parse(req.body);
    const settings = await this.userService.createSettings(res.locals.userId, input);
    res.status(201).json(successResponse(settings));
  };

  updateSettings: RequestHandler = () => {
    throw new HttpException(400, "No editable settings are available");
  };

  onboarding: RequestHandler = async (req: Request, res: Response) => {
    const request = onboardingSchema.parse(req.body);
    const { created, profile } = await this.userService.onboarding(res.locals.userId, request);
    res.status(created ? 201 : 200).json(successResponse(profile));
  }
}
