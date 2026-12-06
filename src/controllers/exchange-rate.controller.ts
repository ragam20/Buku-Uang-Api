import type { RequestHandler } from "express";
import { currentExchangeRateSchema } from "../requests/exchange-rate.request.js";
import { successResponse } from "../responses/base.response.js";
import type { IExchangeRateService } from "../services/exchange-rate.service.js";

export class ExchangeRateController {
  constructor(private readonly exchangeRateService: IExchangeRateService) { }

  getCurrentRate: RequestHandler = async (req, res) => {
    const input = currentExchangeRateSchema.parse(req.query);
    const rate = await this.exchangeRateService.getCurrentRate(input);
    res.status(200).json(successResponse(rate));
  };
}
