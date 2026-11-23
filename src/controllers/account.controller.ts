import type { RequestHandler } from "express";
import { accountIdSchema, createAccountSchema, updateAccountSchema } from "../requests/account.request.js";
import { successResponse } from "../responses/base.response.js";
import type { IAccountService } from "../services/account.service.js";

export class AccountController {
  constructor(private readonly accountService: IAccountService) { }

  create: RequestHandler = async (req, res) => {
    const input = createAccountSchema.parse(req.body);
    const created = await this.accountService.create(res.locals.userId, input);
    res.status(201).json(successResponse(created));
  };

  list: RequestHandler = async (_req, res) => {
    const accounts = await this.accountService.list(res.locals.userId);
    res.status(200).json(successResponse(accounts));
  };

  findById: RequestHandler = async (req, res) => {
    const { id } = accountIdSchema.parse(req.params);
    const account = await this.accountService.findById(res.locals.userId, id);
    res.status(200).json(successResponse(account));
  };

  update: RequestHandler = async (req, res) => {
    const { id } = accountIdSchema.parse(req.params);
    const input = updateAccountSchema.parse(req.body);
    const account = await this.accountService.update(res.locals.userId, id, input);
    res.status(200).json(successResponse(account));
  };

  delete: RequestHandler = async (req, res) => {
    const { id } = accountIdSchema.parse(req.params);
    await this.accountService.delete(res.locals.userId, id);
    res.status(200).json(successResponse(null));
  };
}
