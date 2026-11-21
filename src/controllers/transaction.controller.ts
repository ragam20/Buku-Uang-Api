import type { ITransactionService } from "../services/transaction.service.js";

export class TransactionController {
  constructor(private readonly transactionService: ITransactionService) { }
}
