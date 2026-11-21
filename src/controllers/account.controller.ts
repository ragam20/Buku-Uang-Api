import type { IAccountService } from "../services/account.service.js";

export class AccountController {
  constructor(private readonly accountService: IAccountService) { }
}
