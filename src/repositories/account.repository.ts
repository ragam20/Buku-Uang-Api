
import type { Database } from "../db/index.js";

export interface IAccountRepository { }

export class AccountRepository implements IAccountRepository {
  constructor(private readonly db: Database) { }
}
