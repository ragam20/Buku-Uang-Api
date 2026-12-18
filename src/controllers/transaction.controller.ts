import type { Request, RequestHandler, Response } from "express";
import { createTransactionRequest, listTransactionQuerySchema, transactionParamsSchema, transactionSummaryQuerySchema, updateTransactionRequest } from "../requests/transaction.request.js";
import type { ITransactionService } from "../services/transaction.service.js";
import { successResponse } from "../responses/base.response.js";
import { getPaginationMeta, parsePagination } from "../utils/http.utils.js";

export class TransactionController {
  constructor(private readonly transactionService: ITransactionService) { }

  summary: RequestHandler = async (req, res) => {
    const { date } = transactionSummaryQuerySchema.parse(req.query);
    const result = await this.transactionService.getSummary(res.locals.userId, date);
    res.status(200).json(successResponse(result));
  };

  create: RequestHandler = async (req: Request, res: Response) => {
    const request = createTransactionRequest.parse(req.body);
    const createResult = await this.transactionService.create(res.locals.userId, request);
    res.status(200).json(successResponse(createResult));
  };

  delete = async (req: Request, res: Response) => {
    const { id: transactionId } = transactionParamsSchema.parse(req.params);
    const deleteResult = await this.transactionService.delete(res.locals.userId, transactionId);
    res.status(200).json(successResponse(deleteResult));
  };

  update: RequestHandler = async (req: Request, res: Response) => {
    const { id } = transactionParamsSchema.parse(req.params);
    const input = updateTransactionRequest.parse(req.body);
    await this.transactionService.update(res.locals.userId, id, input);
    res.status(204).end();
  };

  list = async (req: Request, res: Response) => {
    const pagination = parsePagination(req.query, 5);
    const input = listTransactionQuerySchema.parse(req.query);
    const { items, total } = await this.transactionService.list(res.locals.userId, pagination.limit, pagination.offset, input);
    res.status(200).json(successResponse(items, { pagination: getPaginationMeta(pagination, total) }))
  };

  getById = async (req: Request, res: Response) => {
    const { id: transactionId } = transactionParamsSchema.parse(req.params);
    const result = await this.transactionService.getById(res.locals.userId, transactionId);
    res.status(200).json(successResponse(result));
  };
}
