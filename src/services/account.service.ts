
import { HttpException } from "../exceptions/http.execption.js";
import type { IAccountRepository } from "../repositories/account.repository.js";
import type { CreateAccountInput, UpdateAccountInput } from "../requests/account.request.js";
import type { AccountResponse } from "../responses/account.response.js";
import type { Account, AccountCurrency } from "../types/account.types.js";
import type { SortOrder } from "../utils/http.utils.js";

export interface IAccountService {
  create(userId: string, input: CreateAccountInput): Promise<AccountResponse>;
  list(userId: string, limit: number, offset: number, nameOrder?: SortOrder, search?: string): Promise<{ items: AccountResponse[]; total: number }>;
  findById(userId: string, id: string): Promise<AccountResponse>;
  update(userId: string, id: string, input: UpdateAccountInput): Promise<AccountResponse>;
  delete(userId: string, id: string): Promise<void>;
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

  public async list(userId: string, limit: number, offset: number, nameOrder?: SortOrder, search?: string): Promise<{ items: AccountResponse[]; total: number }> {
    const { items, total } = await this.accountRepo.list(userId, limit, offset, nameOrder, search);
    return { items: items.map(({ account, currency }) => toAccountResponse(account, currency)), total };
  }

  public async findById(userId: string, id: string): Promise<AccountResponse> {
    const row = await this.accountRepo.findByIdWithCurrency(userId, id);
    if (!row) throw new HttpException(404, "Account not found");
    return toAccountResponse(row.account, row.currency);
  }

  public async update(userId: string, id: string, { name, balance }: UpdateAccountInput): Promise<AccountResponse> {
    const row = await this.accountRepo.update(userId, id, { name, currentBalance: balance });
    if (!row) throw new HttpException(404, "Account not found");
    return toAccountResponse(row.account, row.currency);
  }

  public async delete(userId: string, id: string): Promise<void> {
    const deleted = await this.accountRepo.delete(userId, id);
    if (!deleted) throw new HttpException(404, "Account not found");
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
