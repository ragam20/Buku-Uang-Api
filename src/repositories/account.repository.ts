
import { eq } from "drizzle-orm";
import type { Database } from "../db/index.js";
import { account, currency } from "../db/schema/index.js";
import type { Account, AccountCurrency } from "../types/account.types.js";

type NewAccount = Pick<Account, "userId" | "name" | "initialBalance" | "currentBalance" | "currency_code">;

const currencyFields = {
  id: currency.id,
  name: currency.name,
  symbol: currency.symbol,
  decimalPlaces: currency.decimalPlaces,
};

export interface IAccountRepository {
  findCurrency(code: string): Promise<AccountCurrency | undefined>;
  create(input: NewAccount): Promise<Account>;
}

export class AccountRepository implements IAccountRepository {
  constructor(private readonly db: Database) { }

  public async findCurrency(code: string): Promise<AccountCurrency | undefined> {
    const [row] = await this.db.select(currencyFields).from(currency).where(eq(currency.code, code));
    return row;
  }

  public async create(input: NewAccount): Promise<Account> {
    const [created] = await this.db.insert(account).values(input).returning();
    if (!created) throw new Error("Account insert returned no row");
    return created;
  }
}
