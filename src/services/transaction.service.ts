import type { Database } from "../db/index.js";
import { HttpException } from "../exceptions/http.execption.js";
import type { IAccountRepository, LockedAccount } from "../repositories/account.repository.js";
import type { ICategoryRepository } from "../repositories/category.repository.js";
import type { IExchangeRateRepository } from "../repositories/exchange-rate.repository.js";
import type { ILedgerEntryRepository } from "../repositories/ledger-entry.repository.js";
import type { ITransactionRepository } from "../repositories/transaction.repository.js";
import type { IUserRepository } from "../repositories/user.repository.js";
import type { ListTransactionInput, UpdateTransactionInput } from "../requests/transaction.request.js";
import type { CreateTransactionResponse, TransactionResponse, TransactionSummaryResponse } from "../responses/transaction.response.js";
import type { Category } from "../types/category.types.js";
import type { CreateTransactionInput, Transaction, TransactionChanges, TransactionResult } from "../types/transaction.types.js";

type TransactionExecutor = Pick<Database, "select" | "update" | "insert" | "delete" | "execute">;
type LockedTransaction = {
  tx: TransactionExecutor;
  original: Transaction;
  accounts: Map<string, LockedAccount>;
  category: Category | undefined;
};
type Posting = { accountId: string; amount: string };
type FinancialEdit = { changes: TransactionChanges; previous: Map<string, string>; next: Posting[] };

export interface ITransactionService {
  getSummary(userId: string, date: string): Promise<TransactionSummaryResponse>;
  create: (userId: string, input: CreateTransactionInput) => Promise<CreateTransactionResponse>;
  delete: (userId: string, transactionId: string) => Promise<{ id: string }>;
  update: (userId: string, transactionId: string, input: UpdateTransactionInput) => Promise<void>;
  list: (userId: string, limit: number, offset: number, input?: ListTransactionInput) => Promise<{ items: TransactionResponse[]; total: number }>;
  getById: (userId: string, transactionId: string) => Promise<TransactionResponse>;
}

export class TransactionService implements ITransactionService {
  constructor(
    private readonly db: Database,
    private readonly transactionRepo: ITransactionRepository,
    private readonly accountRepo: IAccountRepository,
    private readonly categoryRepo: ICategoryRepository,
    private readonly ledgerRepo: ILedgerEntryRepository,
    private readonly exchangeRateRepo: Pick<IExchangeRateRepository, "findUsdCrossRate" | "findHistoricalSnapshotRate">,
    private readonly userRepo: Pick<IUserRepository, "findSetting">,
  ) { }

  public async getSummary (userId: string, date: string): Promise<TransactionSummaryResponse> {
    const settings = await this.userRepo.findSetting(userId);
    if (!settings) throw new HttpException(404, "User settings not found");
    const { baseCurrency } = settings;
    const day = await this.transactionRepo.findSummary(userId, date, baseCurrency);
    if (day?.missingSourceCurrency != null) {
      throw new HttpException(503, `Historical exchange rate unavailable for ${day.missingSourceCurrency} to ${baseCurrency} on ${date}`);
    }
    return {
      currency: baseCurrency,
      income: day?.income ?? "0",
      expense: day?.expense ?? "0",
      netTotal: day?.netTotal ?? "0",
    };
  }

  public async create(userId: string, input: CreateTransactionInput): Promise<CreateTransactionResponse> {
    switch (input.type) {
      case "transfer":
        return this.createTransfer(userId, input);
      case "income":
      case "expense": {
        const { type, accountId, categoryId, name, date, description, exchangeRate } = input;
        const amount = String(input.amount);
        const delta = type === "expense" ? `-${amount}` : amount;

        return this.db.transaction(async (tx) => {
          const category = await this.categoryRepo.findByIdForShare(userId, categoryId, tx);
          if (!category) throw new HttpException(404, "Category not found");
          if (category.parentId === null || category.categoryType !== type) {
            throw new HttpException(400, "Choose a category that matches the transaction type");
          }

          const [account] = await this.accountRepo.findAccountsForUpdate(userId, [accountId], tx);
          if (!account) throw new HttpException(404, "Account not found");
          const snapshot = await this.resolveRateSnapshot(userId, account.currencyCode, date, exchangeRate, tx);

          const accountUpdated = await this.accountRepo.adjustBalance(userId, accountId, delta, tx);
          if (!accountUpdated) throw new HttpException(404, "Account not found");

          const created = await this.transactionRepo.create({
            type,
            userId,
            name,
            amount,
            transactionDate: date,
            accountId,
            categoryId,
            description,
            ...snapshot,
          }, tx);

          await this.ledgerRepo.create({ transactionId: created.id, accountId, amount: delta }, tx);
          return {
            transactionId: created.id,
            type: created.type,
            appliedExchangeRate: created.appliedExchangeRate,
            exchangeRateCurrency: created.exchangeRateCurrency,
          };
        });
      }
    }
  };

  private async resolveRateSnapshot(
    userId: string, sourceCurrency: string, date: string, suppliedRate: string | number | undefined,
    tx: TransactionExecutor,
  ): Promise<{ appliedExchangeRate: string; exchangeRateCurrency: string }> {
    const settings = await this.userRepo.findSetting(userId, tx);
    if (!settings) throw new HttpException(404, "User settings not found");
    const exchangeRateCurrency = settings.baseCurrency;

    const appliedExchangeRate = sourceCurrency === exchangeRateCurrency ? "1"
      : suppliedRate !== undefined ? String(suppliedRate)
        : await this.exchangeRateRepo.findHistoricalSnapshotRate(sourceCurrency, exchangeRateCurrency, date, tx);
    if (appliedExchangeRate === undefined) {
      throw new HttpException(503, `Historical exchange rate unavailable for ${sourceCurrency} to ${exchangeRateCurrency} on ${date}`);
    }

    return { appliedExchangeRate, exchangeRateCurrency };
  }

  private async createTransfer(
    userId: string,
    { sourceAccountId, destinationAccountId, amount: sourceAmount, exchangeRate, name, date, description }:
      Extract<CreateTransactionInput, { type: "transfer" }>,
  ): Promise<CreateTransactionResponse> {
    const amount = String(sourceAmount);

    return this.db.transaction(async (tx) => {
      const accounts = await this.accountRepo.findAccountsForUpdate(userId, [sourceAccountId, destinationAccountId], tx);
      const source = accounts.find(({ id }) => id === sourceAccountId);
      const destination = accounts.find(({ id }) => id === destinationAccountId);
      if (!source || !destination) throw new HttpException(404, "Account not found");

      const sameCurrency = source.currencyCode === destination.currencyCode;
      if (!sameCurrency && exchangeRate === undefined) {
        throw new HttpException(400, "Exchange rate is required for different currencies");
      }

      const rate = String(exchangeRate ?? 1);
      const calculation = await this.transactionRepo.calculateTransfer({
        amount,
        rate,
        sourceScale: transferScale(source.currencyCode, source.decimalPlaces),
        destinationScale: transferScale(destination.currencyCode, destination.decimalPlaces),
        balances: { source: source.currentBalance, destination: destination.currentBalance },
      }, tx);
      if (!calculation.validAmount) {
        throw new HttpException(400, "Amount exceeds the source currency precision or supported range");
      }
      if (sameCurrency && !calculation.rateIsOne) {
        throw new HttpException(400, "Exchange rate must be 1 for the same currency");
      }
      if (!calculation.validRate) {
        throw new HttpException(400, "Exchange rate exceeds the supported precision or range");
      }
      if (!calculation.validDestinationAmount) {
        throw new HttpException(422, "Converted amount rounds to zero or exceeds the supported range");
      }
      if (!calculation.balancesFit) {
        throw new HttpException(422, "Transfer would put an account balance outside the supported range");
      }

      const debit = `-${amount}`;
      const credit = calculation.destinationAmount;
      const sourceUpdated = await this.accountRepo.adjustBalance(userId, sourceAccountId, debit, tx);
      const destinationUpdated = await this.accountRepo.adjustBalance(userId, destinationAccountId, credit, tx);
      if (!sourceUpdated || !destinationUpdated) throw new HttpException(404, "Account not found");

      const created = await this.transactionRepo.create({
        type: "transfer",
        userId,
        name,
        description,
        amount,
        transactionDate: date,
        sourceAccountId,
        destinationAccountId,
        appliedExchangeRate: sameCurrency ? "1" : rate,
        destinationAmount: credit,
      }, tx);

      await this.ledgerRepo.create({ transactionId: created.id, accountId: sourceAccountId, amount: debit }, tx);
      await this.ledgerRepo.create({ transactionId: created.id, accountId: destinationAccountId, amount: credit }, tx);
      return { transactionId: created.id, type: created.type };
    });
  }

  public async delete(userId: string, transactionId: string): Promise<{ id: string }> {
    return this.withLockedTransaction(userId, transactionId, async ({ tx, original, accounts }) => {
      // Skip balance reversal if none of the linked accounts are still active.
      if (accounts.size > 0) {
        // Check that every active account has a ledger entry before changing any balance.
        const ledgerEntries = await this.ledgerRepo.findByTxId(original.id, tx);
        const ledgerAccountIds = new Set(ledgerEntries.map(({ accountId }) => accountId));
        if ([...accounts.keys()].some((accountId) => !ledgerAccountIds.has(accountId))) {
          throw new HttpException(404, "Ledger Entry not found");
        }

        // Undo each original posting for the active accounts.
        const entriesToReverse = ledgerEntries.filter(({ accountId }) => accounts.has(accountId));
        for (const { accountId, amount } of entriesToReverse) {
          const delta = amount.startsWith("-") ? amount.slice(1) : `-${amount}`;
          const updated = await this.accountRepo.adjustBalance(userId, accountId, delta, tx);
          if (!updated) {
            throw new HttpException(500, "Failed to adjust account balance.");
          }
        }
      }

      // Deleting the transaction cascades to any remaining ledger entries.
      const deleted = await this.transactionRepo.delete(userId, transactionId, tx);
      if (!deleted) {
        throw new HttpException(404, "Transaction not found");
      }
      return deleted;
    });
  };

  public async update(userId: string, transactionId: string, input: UpdateTransactionInput): Promise<void> {
    return this.withLockedTransaction(userId, transactionId, async (locked) => {
      const { tx, original, category, accounts } = locked;
      const { name, description, date, categoryId, accountId, sourceAccountId, destinationAccountId, amount, exchangeRate } = input;
      const singleAccount = original.type === "income" || original.type === "expense";
      const transfer = original.type === "transfer";
      const includesFinancialFields = amount !== undefined || accountId !== undefined
        || sourceAccountId !== undefined || destinationAccountId !== undefined;

      if ((!singleAccount && (categoryId !== undefined || accountId !== undefined || exchangeRate !== undefined))
        || (!transfer && (sourceAccountId !== undefined || destinationAccountId !== undefined))
        || (original.type === "balance_adjustment" && (date !== undefined || includesFinancialFields))) {
        throw new HttpException(400, "Field is not editable for this transaction type");
      }

      const changes: TransactionChanges = {};
      if (name !== undefined && name !== original.name) changes.name = name;
      if (description !== undefined && description !== original.description) changes.description = description;
      if (date !== undefined && date !== original.transactionDate) changes.transactionDate = date;
      if (categoryId !== undefined) {
        if (categoryId !== null) {
          if (!category) throw new HttpException(404, "Category not found");
          if (category.parentId === null || category.categoryType !== original.type) {
            throw new HttpException(400, "Choose a category that matches the transaction type");
          }
        }
        if (categoryId !== original.categoryId) changes.categoryId = categoryId;
      }

      const edit = includesFinancialFields ? await this.getFinancialEdit(locked, input) : undefined;
      if (singleAccount && (exchangeRate !== undefined || (accountId !== undefined && accountId !== original.accountId))) {
        const previous = linkedAccount(accounts, original.accountId);
        const next = requestedAccount(accounts, accountId ?? previous.id);
        if (exchangeRate !== undefined || previous.currencyCode !== next.currencyCode) {
          Object.assign(changes, await this.resolveRateSnapshot(
            userId, next.currencyCode, date ?? original.transactionDate, exchangeRate, tx,
          ));
        }
      }

      if (edit) {
        await this.replacePostings(userId, original.id, edit, tx);
        Object.assign(changes, edit.changes);
      }

      if (Object.keys(changes).length > 0) {
        await this.transactionRepo.update(userId, original.id, changes, tx);
      }
    }, input);
  }

  private async withLockedTransaction<T>(
    userId: string,
    transactionId: string,
    run: (locked: LockedTransaction) => Promise<T>,
    input?: UpdateTransactionInput,
  ): Promise<T> {
    while (true) {
      const completed = await this.db.transaction(async (tx) => {
        const initial = await this.transactionRepo.findForWrite(userId, transactionId, tx);
        if (!initial) throw new HttpException(404, "Transaction not found");

        // Category and account deletion lock their own rows before touching transactions.
        const category = input?.categoryId
          ? await this.categoryRepo.findByIdForShare(userId, input.categoryId, tx)
          : undefined;
        const ids = new Set([
          initial.accountId, initial.sourceAccountId, initial.destinationAccountId,
          input?.accountId, input?.sourceAccountId, input?.destinationAccountId,
        ].filter((id): id is string => typeof id === "string"));
        const accounts = await this.accountRepo.findAccountsForUpdate(userId, [...ids], tx);
        const original = await this.transactionRepo.findForWrite(userId, transactionId, tx, true);
        if (!original) throw new HttpException(404, "Transaction not found");

        if (original.accountId !== initial.accountId || original.sourceAccountId !== initial.sourceAccountId
          || original.destinationAccountId !== initial.destinationAccountId) {
          return undefined; // Release locks and take the new account set in order.
        }

        return { result: await run({ tx, original, accounts: new Map(accounts.map((account) => [account.id, account])), category }) };
      }, { isolationLevel: "read committed" });
      if (completed !== undefined) return completed.result;
    }
  }

  private async getFinancialEdit(
    { tx, original, accounts }: LockedTransaction, input: UpdateTransactionInput,
  ): Promise<FinancialEdit | undefined> {
    const amount = input.amount ?? original.amount;
    const amountChanged = decimalKey(amount) !== decimalKey(original.amount);

    if (original.type !== "transfer") {
      const previous = linkedAccount(accounts, original.accountId);
      const next = requestedAccount(accounts, input.accountId ?? previous.id);
      if (!amountChanged && next.id === previous.id) return undefined;

      if (previous.currencyCode !== next.currencyCode) {
        if (input.amount === undefined) throw new HttpException(400, "Amount is required when changing account currency");
        const fraction = decimalKey(amount).split(".")[1] ?? "";
        if (fraction.length > transferScale(next.currencyCode, next.decimalPlaces)) {
          throw new HttpException(400, "Amount exceeds the account currency precision");
        }
      }

      const expense = original.type === "expense";
      const previousPostings = await this.getConsistentPostings(original.id, [
        { accountId: previous.id, amount: expense ? `-${original.amount}` : original.amount },
      ], tx);
      return {
        changes: { accountId: next.id, ...(amountChanged ? { amount } : {}) },
        previous: previousPostings,
        next: [{ accountId: next.id, amount: expense ? `-${amount}` : amount }],
      };
    }

    const previousSource = linkedAccount(accounts, original.sourceAccountId);
    const previousDestination = linkedAccount(accounts, original.destinationAccountId);
    const source = requestedAccount(accounts, input.sourceAccountId ?? previousSource.id);
    const destination = requestedAccount(accounts, input.destinationAccountId ?? previousDestination.id);
    if (source.id === destination.id) throw new HttpException(400, "Choose different source and destination accounts");
    if (!amountChanged && source.id === previousSource.id && destination.id === previousDestination.id) return undefined;

    if (original.appliedExchangeRate === null || original.destinationAmount === null) throw invalidLedger();
    const previousPostings = await this.getConsistentPostings(original.id, [
      { accountId: previousSource.id, amount: `-${original.amount}` },
      { accountId: previousDestination.id, amount: original.destinationAmount },
    ], tx);
    const samePair = source.currencyCode === previousSource.currencyCode && destination.currencyCode === previousDestination.currencyCode;
    const sameCurrency = source.currencyCode === destination.currencyCode;
    const rate = samePair ? original.appliedExchangeRate : sameCurrency ? "1" :
      await this.exchangeRateRepo.findUsdCrossRate(source.currencyCode, destination.currencyCode, tx);
    if (rate === null) throw new HttpException(503, "Exchange rate is currently unavailable");

    const calculation = await this.transactionRepo.calculateTransfer({
      amount,
      rate,
      sourceScale: transferScale(source.currencyCode, source.decimalPlaces),
      destinationScale: transferScale(destination.currencyCode, destination.decimalPlaces),
    }, tx);
    if (!calculation.validAmount) throw new HttpException(400, "Amount exceeds the source currency precision or supported range");
    if (!calculation.validRate || (sameCurrency && !calculation.rateIsOne)) {
      if (samePair) throw invalidLedger();
      throw new HttpException(422, "Exchange rate exceeds the supported precision or range");
    }
    if (!calculation.validDestinationAmount) {
      throw new HttpException(422, "Converted amount rounds to zero or exceeds the supported range");
    }

    return {
      changes: {
        sourceAccountId: source.id,
        destinationAccountId: destination.id,
        destinationAmount: calculation.destinationAmount,
        ...(!samePair ? { appliedExchangeRate: rate } : {}),
        ...(amountChanged ? { amount } : {}),
      },
      previous: previousPostings,
      next: [
        { accountId: source.id, amount: `-${amount}` },
        { accountId: destination.id, amount: calculation.destinationAmount },
      ],
    };
  }

  private async getConsistentPostings(
    transactionId: string, expected: Posting[], tx: TransactionExecutor,
  ): Promise<Map<string, string>> {
    const ledger = await this.ledgerRepo.findByTxId(transactionId, tx);
    const postings = new Map(ledger.map(({ accountId, amount }) => [accountId, amount]));
    if (ledger.length !== expected.length || postings.size !== ledger.length || expected.some(({ accountId, amount }) => {
      const posted = postings.get(accountId);
      return posted === undefined || decimalKey(posted) !== decimalKey(amount);
    })) {
      throw invalidLedger();
    }
    return postings;
  }

  private async replacePostings(userId: string, transactionId: string, edit: FinancialEdit, tx: TransactionExecutor): Promise<void> {
    const { previous } = edit;
    const next = new Map(edit.next.map(({ accountId, amount }) => [accountId, amount]));
    const affectedIds = new Set([...previous.keys(), ...next.keys()]);
    for (const id of affectedIds) {
      const oldAmount = previous.get(id) ?? "0";
      const newAmount = next.get(id) ?? "0";
      if (decimalKey(oldAmount) === decimalKey(newAmount)) continue;
      if (!await this.accountRepo.replacePosting(userId, id, oldAmount, newAmount, tx)) {
        throw new HttpException(422, "Edit would put an account balance outside the supported range");
      }
    }

    await this.ledgerRepo.deleteByTxId(transactionId, tx);
    for (const posting of edit.next) await this.ledgerRepo.create({ transactionId, ...posting }, tx);
  }

  public async list(
    userId: string, limit: number, offset: number, input?: ListTransactionInput,
  ): Promise<{ items: TransactionResponse[]; total: number }> {
    const { items, total } = await this.transactionRepo.findAll(userId, limit, offset, input);
    return {
      items: items.map(toTransactionResponse),
      total,
    };
  };

  public async getById(userId: string, transactionId: string): Promise<TransactionResponse> {
    const data = await this.transactionRepo.findById(userId, transactionId);

    if (!data) {
      throw new HttpException(404, "transaction not found");
    }

    return toTransactionResponse(data);
  };
}

function toTransactionResponse({ category, createdAt, updatedAt, exchangeRateCurrency, ...transaction }: TransactionResult): TransactionResponse {
  return {
    ...transaction,
    ...(transaction.type === "income" || transaction.type === "expense" ? { exchangeRateCurrency } : {}),
    category: category && {
      id: category.id,
      name: category.name,
      parentId: category.parentId,
      ...(category.categoryType === null ? {} : { type: category.categoryType }),
    },
    createdAt: createdAt.toISOString(),
    updatedAt: updatedAt.toISOString(),
  };
}

function transferScale(currencyCode: string, decimalPlaces: number | null): number {
  // Account balances and transfer amounts store at most four decimal places.
  return Math.min(4, Math.max(0, decimalPlaces ?? (currencyCode === "IDR" ? 0 : 2)));
}

function linkedAccount(accounts: Map<string, LockedAccount>, accountId: string | null): LockedAccount {
  const account = accountId === null ? undefined : accounts.get(accountId);
  if (!account) throw new HttpException(409, "Financial fields cannot be edited when a linked account is missing");
  return account;
}

function requestedAccount(accounts: Map<string, LockedAccount>, accountId: string): LockedAccount {
  const account = accounts.get(accountId);
  if (!account) throw new HttpException(404, "Account not found");
  return account;
}

function invalidLedger(): HttpException {
  return new HttpException(500, "Transaction ledger is missing or inconsistent");
}

function decimalKey(value: string): string {
  const negative = value.startsWith("-");
  const [whole = "", fraction = ""] = (negative ? value.slice(1) : value).split(".");
  const integer = whole.replace(/^0+/, "") || "0";
  const decimals = fraction.replace(/0+$/, "");
  return `${negative ? "-" : ""}${integer}${decimals ? `.${decimals}` : ""}`;
}
