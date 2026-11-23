
import { HttpException } from "../exceptions/http.execption.js";
import type { IAccountRepository } from "../repositories/account.repository.js";
import type { CreateAccountInput } from "../requests/account.request.js";
import type { Account, AccountCurrency, AccountResponse } from "../types/account.types.js";

export interface IAccountService {
  create(userId: string, input: CreateAccountInput): Promise<AccountResponse>;
}

export class AccountService implements IAccountService {
  constructor(private readonly accountRepo: IAccountRepository) { }

  public async create(userId: string, { name, balance, currencyCode }: CreateAccountInput): Promise<AccountResponse> {
    const currency = await this.accountRepo.findCurrency(currencyCode);
    if (!currency) throw new HttpException(400, "Unsupported currency code");

    const created = await this.accountRepo.create({
      userId,
      name,
      initialBalance: balance,
      currentBalance: balance,
      currency_code: currencyCode,
    });
    return toAccountResponse(created, currency);
  }
}

function toAccountResponse(
  { id, name, currentBalance, currency_code: code }: Account,
  currency: AccountCurrency,
): AccountResponse {
  return {
    id,
    name,
    balance: currentBalance,
    currency: {
      ...currency,
      code,
      symbol: currency.symbol ?? code,
      decimalPlaces: currency.decimalPlaces ?? (code === "IDR" ? 0 : 2),
    },
  };
}
