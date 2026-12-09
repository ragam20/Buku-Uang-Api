import type { RequestHandler } from "express";
import { listLedgerEntriesQuerySchema } from "../requests/ledger-entry.request.js";
import { successResponse } from "../responses/base.response.js";
import type { ILedgerEntryService } from "../services/ledger-entry.service.js";
import { getPaginationMeta, parsePagination } from "../utils/http.utils.js";

export class LedgerEntryController {
  constructor(private readonly ledgerEntryService: ILedgerEntryService) { }

  list: RequestHandler = async (req, res) => {
    const pagination = parsePagination(req.query, 10);
    const input = listLedgerEntriesQuerySchema.parse(req.query);
    const { items, total } = await this.ledgerEntryService.list(res.locals.userId, pagination.limit, pagination.offset, input);
    res.status(200).json(successResponse(items, { pagination: getPaginationMeta(pagination, total) }));
  };
}
