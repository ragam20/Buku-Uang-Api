import type { Database } from "../db/index.js";
import { HttpException } from "../exceptions/http.execption.js";
import type { IAccountRepository } from "../repositories/account.repository.js";
import type { ICategoryRepository } from "../repositories/category.repository.js";
import type { ILedgerEntryRepository } from "../repositories/ledger-entry.repository.js";
import type { ITransactionRepository } from "../repositories/transaction.repository.js";
import type { ListTransactionInput } from "../requests/transaction.request.js";
import type { CreateTransactionResponse, TransactionResponse } from "../responses/transaction.response.js";
import type { CreateTransactionInput, TransactionResult } from "../types/transaction.types.js";

export interface ITransactionService {
  create: (userId: string, input: CreateTransactionInput) => Promise<CreateTransactionResponse>;
  delete: (userId: string, transactionId: string) => Promise<{ id: string }>;
  update: () => Promise<void>;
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
  ) { }

  public async create(userId: string, input: CreateTransactionInput): Promise<CreateTransactionResponse> {
    switch (input.type) {
      case "transfer":
        return this.createTransfer(userId, input);
      case "income":
      case "expense": {
        const { type, accountId, categoryId, name, date, description } = input;
        const amount = String(input.amount);
        const delta = type === "expense" ? `-${amount}` : amount;

        return this.db.transaction(async (tx) => {
          const category = await this.categoryRepo.findByIdForShare(userId, categoryId, tx);
          if (!category) throw new HttpException(404, "Category not found");
          if (category.parentId === null || category.categoryType !== type) {
            throw new HttpException(400, "Choose a category that matches the transaction type");
          }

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
          }, tx);

          await this.ledgerRepo.create({ transactionId: created.id, accountId, amount: delta }, tx);
          return { transactionId: created.id, type: created.type };
        });
      }
    }
  };

  private async createTransfer(
    userId: string,
    { sourceAccountId, destinationAccountId, amount: sourceAmount, exchangeRate, name, date, description }:
      Extract<CreateTransactionInput, { type: "transfer" }>,
  ): Promise<CreateTransactionResponse> {
    const amount = String(sourceAmount);

    return this.db.transaction(async (tx) => {
      const accounts = await this.accountRepo.findTransferAccountsForUpdate(userId, [sourceAccountId, destinationAccountId], tx);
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
        sourceBalance: source.currentBalance,
        destinationBalance: destination.currentBalance,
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
    return this.db.transaction(async (tx) => {
      // Confirm the caller owns the transaction before reading its ledger.
      const transaction = await this.transactionRepo.findById(userId, transactionId, tx);
      if (!transaction) {
        throw new HttpException(404, "Transaction not found");
      }

      // Skip balance reversal if none of the linked accounts are still active.
      const accounts = [transaction.account, transaction.sourceAccount, transaction.destinationAccount];
      const activeAccountIds = accounts.filter((account) => account !== null).map((account) => account.id);
      if (activeAccountIds.length > 0) {
        // Check that every active account has a ledger entry before changing any balance.
        const ledgerEntries = await this.ledgerRepo.findByTxId(transaction.id, tx);
        const ledgerAccountIds = new Set(ledgerEntries.map(({ accountId }) => accountId));
        if (activeAccountIds.some((accountId) => !ledgerAccountIds.has(accountId))) {
          throw new HttpException(404, "Ledger Entry not found");
        }

        // Undo each original posting for the active accounts.
        const entriesToReverse = ledgerEntries.filter(({ accountId }) => activeAccountIds.includes(accountId));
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

  public async update(): Promise<void> {

  };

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

function toTransactionResponse({ category, createdAt, updatedAt, ...transaction }: TransactionResult): TransactionResponse {
  return {
    ...transaction,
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
