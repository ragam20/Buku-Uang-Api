
import { and, desc, eq, isNull } from "drizzle-orm";
import type { Database } from "../db/index.js";
import { account, currency } from "../db/schema/index.js";
import type { Account, AccountCurrency } from "../types/account.types.js";

type NewAccount = Pick<Account, "userId" | "name" | "initialBalance" | "currentBalance" | "currency_code">;
type AccountWithCurrency = { account: Account; currency: AccountCurrency };
type AccountChanges = { name?: string | undefined; currentBalance?: string | undefined };

const currencyFields = {
  id: currency.id,
  name: currency.name,
  symbol: currency.symbol,
  decimalPlaces: currency.decimalPlaces,
};
const accountWithCurrency = { account, currency: currencyFields };

export interface IAccountRepository {
  findCurrency(code: string): Promise<AccountCurrency | undefined>;
  create(input: NewAccount): Promise<Account>;
  list(userId: string): Promise<AccountWithCurrency[]>;
  findById(userId: string, id: string): Promise<AccountWithCurrency | undefined>;
  update(userId: string, id: string, changes: AccountChanges): Promise<AccountWithCurrency | undefined>;
  softDelete(userId: string, id: string): Promise<boolean>;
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

  public async list(userId: string): Promise<AccountWithCurrency[]> {
    return this.db.select(accountWithCurrency).from(account)
      .innerJoin(currency, eq(account.currency_code, currency.code))
      .where(activeAccounts(userId))
      .orderBy(desc(account.createdAt), desc(account.id));
  }

  public async findById(userId: string, id: string): Promise<AccountWithCurrency | undefined> {
    const [row] = await this.db.select(accountWithCurrency).from(account)
      .innerJoin(currency, eq(account.currency_code, currency.code))
      .where(activeAccount(userId, id));
    return row;
  }

  public async update(userId: string, id: string, changes: AccountChanges): Promise<AccountWithCurrency | undefined> {
    const [row] = await this.db.update(account).set(changes).from(currency)
      .where(and(activeAccount(userId, id), eq(account.currency_code, currency.code)))
      .returning(accountWithCurrency);
    return row;
  }

  public async softDelete(userId: string, id: string): Promise<boolean> {
    const [deleted] = await this.db.update(account).set({ deletedAt: new Date() })
      .where(activeAccount(userId, id))
      .returning({ id: account.id });
    return deleted !== undefined;
  }
}

function activeAccounts(userId: string) {
  return and(eq(account.userId, userId), isNull(account.deletedAt));
}

function activeAccount(userId: string, id: string) {
  return and(eq(account.id, id), activeAccounts(userId));
}
