
import type { ITransactionRepository } from "../repositories/transaction.repository.js";

export interface ITransactionService { }

export class TransactionService implements ITransactionService {
  constructor(private readonly transactionRepo: ITransactionRepository) { }
}
