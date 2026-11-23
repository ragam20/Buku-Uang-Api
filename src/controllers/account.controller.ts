import type { RequestHandler } from "express";
import { createAccountSchema } from "../requests/account.request.js";
import { successResponse } from "../responses/base.response.js";
import type { IAccountService } from "../services/account.service.js";

export class AccountController {
  constructor(private readonly accountService: IAccountService) { }

  create: RequestHandler = async (req, res) => {
    const input = createAccountSchema.parse(req.body);
    const created = await this.accountService.create(res.locals.userId, input);
    res.status(201).json(successResponse(created));
  };
}
