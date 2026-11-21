import type { Database } from "../db/index.js";

export interface IUserRepository { }

export class UserRepository implements IUserRepository {
  constructor(private readonly db: Database) { }
}
