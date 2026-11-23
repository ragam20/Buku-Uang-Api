import type { Request, RequestHandler, Response } from "express";
import type { IUserService } from "../services/user.service.js";
import { successResponse } from "../responses/base.response.js";
import { createUserSettingsSchema } from "../requests/user.request.js";
import { HttpException } from "../exceptions/http.execption.js";

export class UserController {
  constructor(private readonly userService: IUserService) { }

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

  onboarding: RequestHandler = (req: Request, res: Response) => {

  }
}
