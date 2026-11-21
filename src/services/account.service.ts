
import type { IAccountRepository } from "../repositories/account.repository.js";

export interface IAccountService { }

export class AccountService implements IAccountService {
  constructor(private readonly accountRepo: IAccountRepository) { }
}
