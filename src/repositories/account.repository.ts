
import { and, asc, count, desc, eq, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import type { Database } from "../db/index.js";
import { account, currency, transaction } from "../db/schema/index.js";
import type { Account, AccountCurrency } from "../types/account.types.js";
import type { SortOrder } from "../utils/http.utils.js";
import type { ILedgerEntryRepository } from "./ledger-entry.repository.js";

type NewAccount = Pick<Account, "userId" | "name" | "initialBalance" | "currentBalance" | "currency_code">;
type AccountWithCurrency = { account: Account; currency: AccountCurrency };
export type LockedAccount = Pick<Account, "id" | "currentBalance"> & {
  currencyCode: string;
  decimalPlaces: number | null;
};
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
  list(userId: string, limit: number, offset: number, nameOrder?: SortOrder, search?: string): Promise<{ items: AccountWithCurrency[]; total: number }>;
  findByIdWithCurrency(userId: string, id: string): Promise<AccountWithCurrency | undefined>;
  findAccountsForUpdate(userId: string, ids: string[], executor: Pick<Database, "select">): Promise<LockedAccount[]>;
  findById(userId: string, id: string): Promise<Account | undefined>;
  adjustBalance(userId: string, id: string, delta: string, executor: Pick<Database, "update">): Promise<boolean>;
  replacePosting(userId: string, id: string, oldAmount: string, newAmount: string, executor: Pick<Database, "update">): Promise<boolean>;
  update(userId: string, id: string, changes: AccountChanges): Promise<AccountWithCurrency | undefined>;
  delete(userId: string, id: string): Promise<boolean>;
}

export class AccountRepository implements IAccountRepository {
  constructor(
    private readonly db: Database,
    private readonly ledgerEntryRepo: Pick<ILedgerEntryRepository, "create">,
  ) { }

  public async findCurrency(code: string): Promise<AccountCurrency | undefined> {
    const [row] = await this.db.select(currencyFields).from(currency).where(eq(currency.code, code));
    return row;
  }

  public async create(input: NewAccount): Promise<Account> {
    const [created] = await this.db.insert(account).values(input).returning();
    if (!created) throw new Error("Account insert returned no row");
    return created;
  }

  public async list(userId: string, limit: number, offset: number, nameOrder?: SortOrder, search?: string): Promise<{ items: AccountWithCurrency[]; total: number }> {
    const normalizedName = sql`lower(${account.name})`;
    const matchingAccounts = and(
      activeAccounts(userId),
      search ? sql<boolean>`strpos(${normalizedName}, lower(${search})) > 0` : undefined,
    );
    const orderBy = [desc(account.createdAt), desc(account.id)];
    if (nameOrder !== undefined) {
      orderBy.unshift(nameOrder === "asc" ? asc(normalizedName) : desc(normalizedName));
    }

    return this.db.transaction(async (tx) => {
      const items = await tx.select(accountWithCurrency).from(account)
        .innerJoin(currency, eq(account.currency_code, currency.code))
        .where(matchingAccounts)
        .orderBy(...orderBy)
        .limit(limit)
        .offset(offset);
      const [row] = await tx.select({ total: count() }).from(account).where(matchingAccounts);
      if (!row) throw new Error("Account count returned no row");
      return { items, total: row.total };
    }, { isolationLevel: "repeatable read", accessMode: "read only" });
  }

  public async findByIdWithCurrency(userId: string, id: string): Promise<AccountWithCurrency | undefined> {
    const [row] = await this.db.select(accountWithCurrency).from(account)
      .innerJoin(currency, eq(account.currency_code, currency.code))
      .where(activeAccount(userId, id));
    return row;
  }

  public async findById(userId: string, id: string): Promise<Account | undefined> {
    const [row] = await this.db.select().from(account)
      .where(and(eq(account.id, id), eq(account.userId, userId), isNotNull(account.deletedAt)))
    return row;
  }

  public async findAccountsForUpdate(
    userId: string,
    ids: string[],
    executor: Pick<Database, "select">,
  ): Promise<LockedAccount[]> {
    if (ids.length === 0) return [];

    return executor.select({
      id: account.id,
      currentBalance: account.currentBalance,
      currencyCode: account.currency_code,
      decimalPlaces: currency.decimalPlaces,
    }).from(account)
      .innerJoin(currency, eq(account.currency_code, currency.code))
      .where(and(activeAccounts(userId), inArray(account.id, ids)))
      .orderBy(asc(account.id))
      .for("update", { of: account });
  }

  public async adjustBalance(userId: string, id: string, delta: string, executor: Pick<Database, "update">): Promise<boolean> {
    const [updated] = await executor.update(account)
      .set({ currentBalance: sql`${account.currentBalance} + ${delta}::numeric` })
      .where(activeAccount(userId, id))
      .returning({ id: account.id });
    return updated !== undefined;
  }

  public async replacePosting(
    userId: string, id: string, oldAmount: string, newAmount: string, executor: Pick<Database, "update">,
  ): Promise<boolean> {
    // Only the final balance has to fit the account column's NUMERIC(20, 4).
    const balance = sql`${account.currentBalance} - ${oldAmount}::numeric + ${newAmount}::numeric`;
    const [updated] = await executor.update(account)
      .set({ currentBalance: balance })
      .where(and(activeAccount(userId, id), sql`abs(${balance}) < 10000000000000000::numeric`))
      .returning({ id: account.id });
    return updated !== undefined;
  }

  public async update(userId: string, id: string, changes: AccountChanges): Promise<AccountWithCurrency | undefined> {
    const { currentBalance } = changes;
    if (currentBalance === undefined) {
      return updateActiveAccount(this.db, userId, id, changes);
    }

    return this.db.transaction(async (tx) => {
      const [locked] = await tx.select({
        delta: sql<string | null>`nullif(${currentBalance}::numeric - ${account.currentBalance}, 0)::text`,
      }).from(account).where(activeAccount(userId, id)).for("update");
      if (!locked) return undefined;

      const { delta } = locked;
      if (delta !== null) {
        const [adjustment] = await tx.insert(transaction).values({
          name: "Balance adjustment",
          amount: delta.startsWith("-") ? delta.slice(1) : delta,
          transactionDate: sql`(current_timestamp AT TIME ZONE 'UTC')::date`,
          userId,
          type: "balance_adjustment",
          accountId: id,
        }).returning({ id: transaction.id });
        if (!adjustment) throw new Error("Balance adjustment insert returned no row");

        await this.ledgerEntryRepo.create({ accountId: id, transactionId: adjustment.id, amount: delta }, tx);
      }

      return updateActiveAccount(tx, userId, id, changes);
    });
  }

  public async delete(userId: string, id: string): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      const target = activeAccount(userId, id);
      const [locked] = await tx.select({ id: account.id })
        .from(account).where(target).for("update");
      if (!locked) return false;

      const matchesAccount = eq(transaction.accountId, id);
      const matchesSource = eq(transaction.sourceAccountId, id);
      const matchesDestination = eq(transaction.destinationAccountId, id);

      await tx.update(transaction).set({
        accountId: sql`case when ${matchesAccount} then null else ${transaction.accountId} end`,
        sourceAccountId: sql`case when ${matchesSource} then null else ${transaction.sourceAccountId} end`,
        destinationAccountId: sql`case when ${matchesDestination} then null else ${transaction.destinationAccountId} end`,
        updatedAt: transaction.updatedAt,
      }).where(or(matchesAccount, matchesSource, matchesDestination));

      await tx.delete(account).where(target);
      return true;
    });
  }
}

async function updateActiveAccount(
  db: Pick<Database, "update">,
  userId: string,
  id: string,
  changes: AccountChanges,
): Promise<AccountWithCurrency | undefined> {
  const [row] = await db.update(account).set(changes).from(currency)
    .where(and(activeAccount(userId, id), eq(account.currency_code, currency.code)))
    .returning(accountWithCurrency);
  return row;
}

function activeAccounts(userId: string) {
  return and(eq(account.userId, userId), isNull(account.deletedAt));
}

function activeAccount(userId: string, id: string) {
  return and(eq(account.id, id), activeAccounts(userId));
}
