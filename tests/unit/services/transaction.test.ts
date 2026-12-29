import assert from "node:assert/strict";
import { test } from "node:test";
import { TransactionService } from "../../../src/services/transaction.service.js";
import type { IAccountRepository, LockedAccount } from "../../../src/repositories/account.repository.js";
import type { ICategoryRepository } from "../../../src/repositories/category.repository.js";
import type { IExchangeRateRepository } from "../../../src/repositories/exchange-rate.repository.js";
import type { ILedgerEntryRepository } from "../../../src/repositories/ledger-entry.repository.js";
import type { ITransactionRepository } from "../../../src/repositories/transaction.repository.js";
import type { IUserRepository } from "../../../src/repositories/user.repository.js";
import type { LedgerEntry, NewLedgerEntry } from "../../../src/types/ledger-entry.types.js";
import type {
  NewTransaction, Transaction, TransactionChanges, TransactionResult, TransferCalculation,
} from "../../../src/types/transaction.types.js";
import { now, settings, stub, timestamps } from "../helpers.js";

const date = "2024-02-29";
const expense = { type: "expense", name: "Lunch", amount: 10, date, accountId: "cash", categoryId: "food" } as const;
const transfer = {
  type: "transfer", name: "Savings", date, sourceAccountId: "usd", destinationAccountId: "cash",
  amount: "10", exchangeRate: "15000",
} as const;
const original: Transaction = {
  id: "tx", type: "expense", userId: "user", name: "Lunch", transactionDate: date, description: null,
  amount: "10.0000", accountId: "cash", categoryId: "food", appliedExchangeRate: "1", exchangeRateCurrency: "IDR",
  sourceAccountId: null, destinationAccountId: null, relatedTransferId: null, destinationAmount: null,
  deletedAt: null, ...timestamps,
};
const originalTransfer: Transaction = {
  ...original, type: "transfer", accountId: null, categoryId: null, sourceAccountId: "usd", destinationAccountId: "cash",
  appliedExchangeRate: "15000", exchangeRateCurrency: null, destinationAmount: "150000",
};
const calculation: TransferCalculation = {
  validAmount: true, validRate: true, rateIsOne: false, validDestinationAmount: true,
  balancesFit: true, destinationAmount: "150000",
};

function entry(accountId: string, amount: string): LedgerEntry {
  return { id: accountId, accountId, transactionId: "tx", amount, deletedAt: null, ...timestamps };
}

function setup(saved = original) {
  const available: LockedAccount[] = [
    { id: "cash", currencyCode: "IDR", decimalPlaces: null, currentBalance: "50000" },
    { id: "bank", currencyCode: "IDR", decimalPlaces: 0, currentBalance: "0" },
    { id: "usd", currencyCode: "USD", decimalPlaces: null, currentBalance: "25" },
    { id: "eur", currencyCode: "EUR", decimalPlaces: 2, currentBalance: "0" },
  ];
  const deltas: [string, string][] = [];
  const replacements: [string, string, string][] = [];
  const created: NewTransaction[] = [];
  const updates: TransactionChanges[] = [];
  const postings: NewLedgerEntry[] = [];
  const accounts = stub<IAccountRepository>({
    findAccountsForUpdate: async (userId, ids) => available.filter(a => userId === "user" && ids.includes(a.id)),
    adjustBalance: async (_, id, delta) => { deltas.push([id, delta]); return true; },
    replacePosting: async (_, id, before, after) => { replacements.push([id, before, after]); return true; },
  });
  const categories = stub<ICategoryRepository>({
    findByIdForShare: async (userId, id) => id === "unknown" ? undefined : {
      id, userId, name: id, parentId: id === "folder" ? null : "folder",
      categoryType: id === "salary" ? "income" : "expense", deletedAt: null, ...timestamps,
    },
  });
  const transactions = stub<ITransactionRepository>({
    create: async input => {
      created.push(input);
      return {
        ...original, type: input.type, appliedExchangeRate: input.appliedExchangeRate ?? null,
        exchangeRateCurrency: input.exchangeRateCurrency ?? null,
      };
    },
    findForWrite: async (userId, id) => userId === saved.userId && id === saved.id ? saved : undefined,
    update: async (_, __, changes) => { updates.push(changes); },
    delete: async (_, id) => ({ id }),
  });
  const ledger = stub<ILedgerEntryRepository>({
    create: async input => { postings.push(input); return entry(input.accountId, input.amount); },
    findByTxId: async () => saved.type === "transfer"
      ? [entry("usd", "-10"), entry("cash", "150000")]
      : [entry("cash", "-10")],
    deleteByTxId: async () => {},
  });
  const rates = stub<IExchangeRateRepository>();
  const users = stub<IUserRepository>({ findSetting: async () => settings });
  const service = new TransactionService(
    stub({ transaction: async run => run(stub()) }), transactions, accounts, categories, ledger, rates, users,
  );
  return { service, transactions, accounts, ledger, rates, users, created, updates, deltas, replacements, postings };
}

test("a day without transactions has a zero summary in the user's base currency", async () => {
  const { service, transactions } = setup();
  transactions.findSummary = async () => undefined;
  assert.deepEqual(await service.getSummary("user", date), {
    currency: "IDR", income: "0", expense: "0", netTotal: "0",
  });
});

test("daily totals preserve decimal amounts and use the selected date and currency", async () => {
  const { service, transactions } = setup();
  const totals = { income: "5.75", expense: "12", netTotal: "-6.25" };
  transactions.findSummary = async (...args) => {
    assert.deepEqual(args, ["user", date, "IDR"]);
    return { ...totals, missingSourceCurrency: null };
  };
  assert.deepEqual(await service.getSummary("user", date), { currency: "IDR", ...totals });
});

test("summary rejects incomplete totals or missing settings", async () => {
  const { service, transactions, users } = setup();
  transactions.findSummary = async () => ({ income: "1", expense: "0", netTotal: "1", missingSourceCurrency: "USD" });
  await assert.rejects(service.getSummary("user", date), { status: 503, message: /USD to IDR on 2024-02-29/ });
  users.findSetting = async () => undefined;
  await assert.rejects(service.getSummary("user", date), { status: 404 });
});

for (const [type, categoryId, delta] of [["income", "salary", "10"], ["expense", "food", "-10"]] as const) {
  test(`${type} posts the signed amount and uses a unit rate in the base currency`, async () => {
    const { service, created, deltas, postings } = setup();
    const result = await service.create("user", { ...expense, type, categoryId, exchangeRate: "99" });

    assert.deepEqual(result, { type, transactionId: "tx", appliedExchangeRate: "1", exchangeRateCurrency: "IDR" });
    assert.deepEqual(created, [{
      type, userId: "user", categoryId, accountId: "cash", name: "Lunch", amount: "10", transactionDate: date,
      description: undefined, appliedExchangeRate: "1", exchangeRateCurrency: "IDR",
    }]);
    assert.deepEqual(deltas, [["cash", delta]]);
    assert.deepEqual(postings, [{ transactionId: "tx", accountId: "cash", amount: delta }]);
  });
}

test("a provided foreign rate takes precedence over historical lookup", async () => {
  const { service, created } = setup();
  await service.create("user", { ...expense, accountId: "usd", exchangeRate: "15555.123456789012345678" });
  assert.equal(created[0]?.appliedExchangeRate, "15555.123456789012345678");
  assert.equal(created[0]?.exchangeRateCurrency, "IDR");
});

test("foreign expense uses the historical rate at the transaction date", async () => {
  const { service, rates } = setup();
  rates.findHistoricalSnapshotRate = async (base, quote, day) => {
    assert.deepEqual([base, quote, day], ["USD", "IDR", date]);
    return "15300";
  };
  const result = await service.create("user", { ...expense, accountId: "usd" });
  assert.equal(result.appliedExchangeRate, "15300");
});

for (const [reason, fields, status] of [
  ["unavailable category", { categoryId: "unknown" }, 404],
  ["folder as category", { categoryId: "folder" }, 400],
  ["mismatched category type", { categoryId: "salary" }, 400],
  ["unavailable account", { accountId: "other" }, 404],
  ["missing historical rate", { accountId: "usd" }, 503],
] as const) {
  test(`expense with ${reason} fails before any posting`, async () => {
    const { service, rates, created, deltas, postings } = setup();
    rates.findHistoricalSnapshotRate = async () => undefined;
    await assert.rejects(service.create("user", { ...expense, ...fields }), { status });
    assert.deepEqual([deltas, created, postings], [[], [], []]);
  });
}

test("missing settings or a disappearing account prevent saving an expense", async () => {
  const { service, users, accounts, created, postings } = setup();
  users.findSetting = async () => undefined;
  await assert.rejects(service.create("user", expense), { status: 404, message: "User settings not found" });
  users.findSetting = async () => settings;
  accounts.adjustBalance = async () => false;
  await assert.rejects(service.create("user", expense), { status: 404, message: "Account not found" });
  assert.deepEqual([created, postings], [[], []]);
});

test("transfer debits the source and credits the rounded destination amount", async () => {
  const { service, transactions, created, deltas, postings } = setup();
  transactions.calculateTransfer = async input => {
    assert.deepEqual(input, {
      amount: "10", rate: "15000.035", sourceScale: 2, destinationScale: 0,
      balances: { source: "25", destination: "50000" },
    });
    return calculation;
  };
  const result = await service.create("user", { ...transfer, exchangeRate: "15000.035" });

  assert.deepEqual(result, { type: "transfer", transactionId: "tx" });
  assert.equal(created[0]?.appliedExchangeRate, "15000.035");
  assert.equal(created[0]?.destinationAmount, "150000");
  assert.deepEqual(deltas, [["usd", "-10"], ["cash", "150000"]]);
  assert.deepEqual(postings, [
    { accountId: "usd", transactionId: "tx", amount: "-10" },
    { accountId: "cash", transactionId: "tx", amount: "150000" },
  ]);
});

test("transfer precision is capped at the four decimals supported by account balances", async () => {
  const { service, transactions, accounts } = setup();
  accounts.findAccountsForUpdate = async () => [
    { id: "usd", currencyCode: "USD", currentBalance: "10", decimalPlaces: 2 },
    { id: "coin", currencyCode: "COIN", currentBalance: "0", decimalPlaces: 8 },
  ];
  transactions.calculateTransfer = async input => {
    assert.equal(input.destinationScale, 4);
    return calculation;
  };
  await service.create("user", { ...transfer, destinationAccountId: "coin" });
});

test("a failed destination balance update prevents saving the transfer and ledger", async () => {
  const { service, transactions, accounts, created, postings } = setup();
  transactions.calculateTransfer = async () => calculation;
  accounts.adjustBalance = async (_, id) => id !== "cash";
  await assert.rejects(service.create("user", transfer), { status: 404 });
  assert.deepEqual([created, postings], [[], []]);
});

test("same-currency transfers default to one and reject a non-unit rate", async () => {
  const { service, transactions, created } = setup();
  const { exchangeRate, ...same } = { ...transfer, sourceAccountId: "bank" };
  transactions.calculateTransfer = async ({ rate }) => ({ ...calculation, rateIsOne: rate === "1", destinationAmount: "10" });
  await service.create("user", same);
  assert.equal(created[0]?.appliedExchangeRate, "1");
  await assert.rejects(service.create("user", { ...same, exchangeRate }), { status: 400, message: /must be 1/ });
  assert.equal(created.length, 1);
});

test("cross-currency transfers need both accounts and an exchange rate", async () => {
  const { service } = setup();
  await assert.rejects(service.create("user", { ...transfer, sourceAccountId: "other" }), { status: 404 });
  await assert.rejects(service.create("user", { ...transfer, exchangeRate: undefined }), { status: 400, message: /required/ });
});

for (const [flag, status] of [
  ["validAmount", 400], ["validRate", 400], ["validDestinationAmount", 422], ["balancesFit", 422],
] as const) {
  test(`transfer rejects failed ${flag} validation before debiting either account`, async () => {
    const { service, transactions, deltas, created } = setup();
    transactions.calculateTransfer = async () => ({ ...calculation, [flag]: false });
    await assert.rejects(service.create("user", transfer), { status });
    assert.deepEqual([deltas, created], [[], []]);
  });
}

test("renaming and uncategorizing an expense leaves equivalent amounts and postings alone", async () => {
  const { service, updates, replacements, postings } = setup();
  await service.update("user", "tx", { name: "Dinner", categoryId: null, amount: "0010.00" });
  assert.deepEqual(updates, [{ name: "Dinner", categoryId: null }]);
  assert.deepEqual([replacements, postings], [[], []]);
});

test("a no-op edit writes nothing", async () => {
  const { service, updates, replacements } = setup();
  await service.update("user", "tx", { name: "Lunch", date, accountId: "cash", amount: "10" });
  assert.deepEqual([updates, replacements], [[], []]);

  const unchanged = setup(originalTransfer);
  await unchanged.service.update("user", "tx", { sourceAccountId: "usd", amount: "10.00" });
  assert.deepEqual([unchanged.updates, unchanged.replacements], [[], []]);
});

test("changing only the rate and metadata does not affect account balances", async () => {
  const { service, updates, replacements, postings } = setup({ ...original, accountId: "usd" });
  await service.update("user", "tx", { exchangeRate: "15700.5", categoryId: "other", description: "Dinner" });
  assert.deepEqual(updates, [{
    appliedExchangeRate: "15700.5", exchangeRateCurrency: "IDR", categoryId: "other", description: "Dinner",
  }]);
  assert.deepEqual([replacements, postings], [[], []]);
});

test("moving an expense between accounts in the same currency preserves its saved rate", async () => {
  const { service, updates, replacements, postings } = setup({
    ...original, exchangeRateCurrency: "USD", appliedExchangeRate: "0.000064",
  });
  await service.update("user", "tx", { accountId: "bank" });
  assert.deepEqual(updates, [{ accountId: "bank" }]);
  assert.deepEqual(replacements, [["cash", "-10", "0"], ["bank", "0", "-10.0000"]]);
  assert.deepEqual(postings, [{ transactionId: "tx", accountId: "bank", amount: "-10.0000" }]);
});

test("moving an expense between currencies replaces its posting and snapshots the new rate", async () => {
  const { service, rates, ledger, replacements, updates, postings } = setup();
  const removed: string[] = [];
  ledger.deleteByTxId = async id => { removed.push(id); };
  rates.findHistoricalSnapshotRate = async (base, quote, day) => {
    assert.deepEqual([base, quote, day], ["USD", "IDR", "2024-02-28"]);
    return "15500";
  };
  await service.update("user", "tx", { date: "2024-02-28", accountId: "usd", amount: "2.50" });
  assert.deepEqual(replacements, [["cash", "-10", "0"], ["usd", "0", "-2.50"]]);
  assert.deepEqual(removed, ["tx"]);
  assert.deepEqual(postings, [{ accountId: "usd", transactionId: "tx", amount: "-2.50" }]);
  assert.deepEqual(updates, [{
    accountId: "usd", amount: "2.50", transactionDate: "2024-02-28", appliedExchangeRate: "15500", exchangeRateCurrency: "IDR",
  }]);
});

test("moving a foreign expense to IDR accepts trailing zeros and resets the rate to one", async () => {
  const { service, ledger, updates, postings } = setup({ ...original, accountId: "usd", appliedExchangeRate: "15000" });
  ledger.findByTxId = async () => [entry("usd", "-10")];
  await service.update("user", "tx", { accountId: "cash", amount: "150000.0000" });
  assert.deepEqual(updates, [{
    accountId: "cash", amount: "150000.0000", appliedExchangeRate: "1", exchangeRateCurrency: "IDR",
  }]);
  assert.deepEqual(postings, [{ accountId: "cash", amount: "-150000.0000", transactionId: "tx" }]);
});

test("changing an income credits the new amount and accepts a scale-equivalent ledger", async () => {
  const { service, ledger, replacements, postings } = setup({ ...original, type: "income" });
  ledger.findByTxId = async () => [entry("cash", "10.0")];
  await service.update("user", "tx", { amount: "20" });
  assert.deepEqual(replacements, [["cash", "10.0", "20"]]);
  assert.deepEqual(postings, [{ transactionId: "tx", accountId: "cash", amount: "20" }]);
});

test("transfer amount edit preserves the original pair's exchange rate", async () => {
  const { service, transactions, replacements, updates } = setup(originalTransfer);
  transactions.calculateTransfer = async ({ amount, rate }) => {
    assert.deepEqual([amount, rate], ["2", "15000"]);
    return { ...calculation, destinationAmount: "30000" };
  };
  await service.update("user", "tx", { amount: "2" });
  assert.deepEqual(replacements, [["usd", "-10", "-2"], ["cash", "150000", "30000"]]);
  assert.deepEqual(updates, [{
    amount: "2", sourceAccountId: "usd", destinationAccountId: "cash", destinationAmount: "30000",
  }]);
});

test("switching a transfer destination currency requires a new cross rate", async () => {
  const { service, rates, transactions, updates, replacements } = setup(originalTransfer);
  rates.findUsdCrossRate = async () => null;
  await assert.rejects(service.update("user", "tx", { destinationAccountId: "eur" }), { status: 503 });
  assert.deepEqual(replacements, []);

  rates.findUsdCrossRate = async (base, quote) => {
    assert.deepEqual([base, quote], ["USD", "EUR"]);
    return "0.9";
  };
  transactions.calculateTransfer = async () => ({ ...calculation, destinationAmount: "9.00" });
  await service.update("user", "tx", { destinationAccountId: "eur" });
  assert.deepEqual(replacements, [["cash", "150000", "0"], ["eur", "0", "9.00"]]);
  assert.deepEqual(updates, [{
    sourceAccountId: "usd", destinationAccountId: "eur", appliedExchangeRate: "0.9", destinationAmount: "9.00",
  }]);
});

for (const [reason, fields, invalid, status] of [
  ["source precision exceeded", { amount: "2.001" }, { validAmount: false }, 400],
  ["corrupt stored rate", { amount: "2" }, { validRate: false }, 500],
  ["invalid new rate", { destinationAccountId: "eur" }, { validRate: false }, 422],
  ["amount rounds to zero", { amount: "2" }, { validDestinationAmount: false }, 422],
] as const) {
  test(`transfer edit rejects an invalid conversion (${reason})`, async () => {
    const { service, transactions, rates, replacements, updates } = setup(originalTransfer);
    rates.findUsdCrossRate = async () => "0.9";
    transactions.calculateTransfer = async () => ({ ...calculation, ...invalid });
    await assert.rejects(service.update("user", "tx", fields), { status });
    assert.deepEqual([replacements, updates], [[], []]);
  });
}

test("changing to two accounts in the same currency resets the transfer rate", async () => {
  const { service, transactions, updates } = setup(originalTransfer);
  transactions.calculateTransfer = async () => ({ ...calculation, rateIsOne: true, destinationAmount: "10" });
  await service.update("user", "tx", { sourceAccountId: "bank" });
  assert.equal(updates[0]?.appliedExchangeRate, "1");
});

for (const [reason, saved, changes, status] of [
  ["transfer fields on expense", original, { sourceAccountId: "usd" }, 400],
  ["category on transfer", originalTransfer, { categoryId: "food" }, 400],
  ["manual rate on transfer", originalTransfer, { exchangeRate: 2 }, 400],
  ["same source and destination", originalTransfer, { sourceAccountId: "cash" }, 400],
  ["balance adjustment amount", { ...original, type: "balance_adjustment" }, { amount: "11" }, 400],
  ["balance adjustment date", { ...original, type: "balance_adjustment" }, { date }, 400],
  ["missing category", original, { categoryId: "unknown" }, 404],
  ["incompatible category", original, { categoryId: "salary" }, 400],
  ["deleted linked account", { ...original, accountId: null }, { amount: "12" }, 409],
  ["unknown target account", original, { accountId: "unknown" }, 404],
  ["missing amount for currency change", original, { accountId: "usd" }, 400],
  ["excess precision for new currency", original, { accountId: "usd", amount: "1.234" }, 400],
  ["missing original rate", { ...originalTransfer, appliedExchangeRate: null }, { amount: "12" }, 500],
] as const) {
  test(`invalid edit leaves balances unchanged for ${reason}`, async () => {
    const { service, updates, replacements } = setup(saved);
    await assert.rejects(service.update("user", "tx", changes), { status });
    assert.deepEqual([updates, replacements], [[], []]);
  });
}

for (const [reason, rows] of [
  ["missing", []], ["duplicate", [entry("cash", "-10"), entry("cash", "-10")]],
  ["wrong sign", [entry("cash", "10")]], ["wrong account", [entry("bank", "-10")]],
] as const) {
  test(`expense edit rejects inconsistent ledger entries (${reason})`, async () => {
    const { service, ledger, replacements } = setup();
    ledger.findByTxId = async () => [...rows];
    await assert.rejects(service.update("user", "tx", { amount: "20" }), { status: 500, message: /ledger/ });
    assert.deepEqual(replacements, []);
  });
}

test("a balance overflow prevents replacing the ledger and transaction", async () => {
  const { service, accounts, updates, postings } = setup();
  accounts.replacePosting = async () => false;
  await assert.rejects(service.update("user", "tx", { amount: "20" }), { status: 422 });
  assert.deepEqual([updates, postings], [[], []]);
});

test("deleting a transfer reverses both credits and debits", async () => {
  const { service, deltas } = setup(originalTransfer);
  assert.deepEqual(await service.delete("user", "tx"), { id: "tx" });
  assert.deepEqual(deltas, [["usd", "10"], ["cash", "-150000"]]);
});

test("deletion reverses only active accounts and allows all accounts to be gone", async () => {
  const { service, deltas } = setup({ ...originalTransfer, sourceAccountId: null });
  await service.delete("user", "tx");
  assert.deepEqual(deltas, [["cash", "-150000"]]);

  const orphan = setup({ ...original, accountId: null });
  assert.deepEqual(await orphan.service.delete("user", "tx"), { id: "tx" });
  assert.deepEqual(orphan.deltas, []);
});

test("deletion retries against the latest account if it changed during locking", async () => {
  const { service, transactions, ledger, deltas } = setup();
  const moved = { ...original, accountId: "bank" };
  const reads = [original, moved, moved, moved];
  transactions.findForWrite = async () => reads.shift();
  ledger.findByTxId = async () => [entry("bank", "-10")];
  await service.delete("user", "tx");
  assert.deepEqual(deltas, [["bank", "10"]]);
});

test("deletion aborts when balance reversal fails", async () => {
  const { service, accounts, transactions } = setup();
  accounts.adjustBalance = async () => false;
  transactions.delete = async () => assert.fail("Transaction must remain when reversal fails");
  await assert.rejects(service.delete("user", "tx"), { status: 500, message: /adjust account balance/ });
});

test("a transaction disappearing during locking or deletion returns not found", async () => {
  const { service, transactions, deltas } = setup();
  transactions.findForWrite = async (_userId, _id, _tx, lock) => lock ? undefined : original;
  await assert.rejects(service.delete("user", "tx"), { status: 404 });
  assert.deepEqual(deltas, []);
  transactions.findForWrite = async () => original;
  transactions.delete = async () => undefined;
  await assert.rejects(service.delete("user", "tx"), { status: 404 });
});

test("an incomplete transfer ledger blocks deletion before any reversal", async () => {
  const { service, ledger, deltas } = setup(originalTransfer);
  ledger.findByTxId = async () => [entry("usd", "-10")];
  await assert.rejects(service.delete("user", "tx"), { status: 404, message: /Ledger/ });
  assert.deepEqual(deltas, []);
});

test("another user's transaction cannot be edited or deleted", async () => {
  const { service, updates, deltas } = setup();
  await assert.rejects(service.update("other", "tx", { name: "Other" }), { status: 404 });
  await assert.rejects(service.delete("other", "tx"), { status: 404 });
  assert.deepEqual([updates, deltas], [[], []]);
});

test("detail and list serialize categories, dates and snapshot currencies by transaction type", async () => {
  const { service, transactions } = setup();
  const row: TransactionResult = {
    id: "tx", type: "expense", name: "Lunch", description: null, transactionDate: date, amount: "10",
    category: { id: "food", name: "Food", categoryType: "expense", parentId: "folder" },
    appliedExchangeRate: "1", exchangeRateCurrency: "IDR", destinationAmount: null,
    account: null, sourceAccount: null, destinationAccount: null, ...timestamps,
  };
  transactions.findById = async (_, id) => id === "tx" ? row : undefined;
  transactions.findAll = async (...args) => {
    assert.deepEqual(args, ["user", 5, 10, { activeDate: date }]);
    const legacy = { ...row, category: { id: "old", name: "Old", parentId: null, categoryType: null } };
    return { items: [row, { ...row, type: "transfer", category: null }, legacy], total: 13 };
  };
  const detail = await service.getById("user", "tx");
  assert.deepEqual(detail.category, { id: "food", name: "Food", type: "expense", parentId: "folder" });
  assert.equal(detail.createdAt, now.toISOString());
  assert.equal(detail.exchangeRateCurrency, "IDR");
  await assert.rejects(service.getById("user", "missing"), { status: 404 });

  const page = await service.list("user", 5, 10, { activeDate: date });
  assert.equal(page.total, 13);
  assert.deepEqual(page.items[0], detail);
  assert.equal(page.items[1]?.category, null);
  assert.ok(!Object.hasOwn(page.items[1]!, "exchangeRateCurrency"));
  assert.deepEqual(page.items[2]?.category, { id: "old", name: "Old", parentId: null });
});
