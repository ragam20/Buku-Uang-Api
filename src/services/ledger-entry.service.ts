import type { ILedgerEntryRepository, LedgerEntryRow } from "../repositories/ledger-entry.repository.js";
import type { ListLedgerEntriesInput } from "../requests/ledger-entry.request.js";
import type { LedgerAccountResponse, LedgerEntryResponse } from "../responses/ledger.response.js";
import type { LedgerEntry, NewLedgerEntry } from "../types/ledger-entry.types.js";

export interface ILedgerEntryService {
  create(input: NewLedgerEntry): Promise<LedgerEntry>;
  list(userId: string, limit: number, offset: number, input: ListLedgerEntriesInput): Promise<{ items: LedgerEntryResponse[]; total: number }>;
}

export class LedgerEntryService implements ILedgerEntryService {
  constructor(private readonly ledgerEntryRepo: ILedgerEntryRepository) { }

  public async create(input: NewLedgerEntry): Promise<LedgerEntry> {
    return this.ledgerEntryRepo.create(input);
  }

  public async list(userId: string, limit: number, offset: number, input: ListLedgerEntriesInput): Promise<{ items: LedgerEntryResponse[]; total: number }> {
    const { items, total } = await this.ledgerEntryRepo.list(userId, limit, offset, input);
    return { items: items.map(toLedgerEntryResponse), total };
  }
}

function toLedgerAccountResponse(
  { id, name, currency_code: code }: LedgerEntryRow["account"],
  currency: LedgerEntryRow["currency"],
): LedgerAccountResponse {
  return {
    id,
    name,
    currency: {
      ...currency,
      code,
      symbol: currency.symbol ?? code,
      decimalPlaces: currency.decimalPlaces ?? (code === "IDR" ? 0 : 2),
    },
  };
}

function toLedgerEntryResponse(row: LedgerEntryRow): LedgerEntryResponse {
  const { entry, account, currency, transaction, category } = row;
  const { type, appliedExchangeRate, destinationAmount, ...details } = transaction;
  const transactionDetails = {
    ...details,
    category: category && {
      id: category.id,
      name: category.name,
      parentId: category.parentId,
      ...(category.categoryType === null ? {} : { type: category.categoryType }),
    },
  };

  return {
    ...entry,
    createdAt: entry.createdAt.toISOString(),
    account: toLedgerAccountResponse(account, currency),
    transaction: type === "transfer"
      ? {
          ...transactionDetails,
          type,
          sourceAccount: row.sourceAccount && row.sourceCurrency && toLedgerAccountResponse(row.sourceAccount, row.sourceCurrency),
          destinationAccount: row.destinationAccount && row.destinationCurrency && toLedgerAccountResponse(row.destinationAccount, row.destinationCurrency),
          appliedExchangeRate,
          destinationAmount,
        }
      : {
          ...transactionDetails,
          type,
          sourceAccount: null,
          destinationAccount: null,
          appliedExchangeRate: null,
          destinationAmount: null,
        },
  };
}
