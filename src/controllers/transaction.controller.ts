import type { Request, RequestHandler, Response } from "express";
import { createTransactionRequest } from "../requests/transaction.request.js";
import type { ITransactionService } from "../services/transaction.service.js";
import { successResponse } from "../responses/base.response.js";

export class TransactionController {
  constructor(private readonly transactionService: ITransactionService) { }

  create: RequestHandler = async (req: Request, res: Response) => {
    const request = createTransactionRequest.parse(req.body);
    const createResult = await this.transactionService.create(res.locals.userId, request);
    res.status(200).json(successResponse(createResult));
  };

  delete = async () => { };

  update = async () => { };

  list = async () => { };

  getById = async () => { };
}
