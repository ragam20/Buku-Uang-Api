
import type { Database } from "../db/index.js";

export interface ITransactionRepository { }

export class TransactionRepository implements ITransactionRepository {
  constructor(private readonly db: Database) { }
}
