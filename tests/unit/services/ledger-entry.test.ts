import assert from "node:assert/strict";
import { test } from "node:test";
import type { LedgerEntryRow } from "../../../src/repositories/ledger-entry.repository.js";
import { LedgerEntryService } from "../../../src/services/ledger-entry.service.js";
import { now, stub, timestamps } from "../helpers.js";

const row: LedgerEntryRow = {
  entry: { id: "entry", accountId: "cash", transactionId: "tx", amount: "-5", createdAt: now },
  account: { id: "cash", name: "Cash", currency_code: "IDR" },
  currency: { id: "idr", name: "Rupiah", symbol: null, decimalPlaces: null },
  transaction: {
    id: "tx", name: "Lunch", type: "expense", amount: "5", transactionDate: "2024-02-29",
    description: null, appliedExchangeRate: "1", destinationAmount: null,
  },
  category: { id: "food", parentId: "folder", categoryType: "expense", name: "Food" },
  sourceAccount: null, sourceCurrency: null, destinationAccount: null, destinationCurrency: null,
};

test("ledger creation retains the signed amount and the account and transaction links", async () => {
  const service = new LedgerEntryService(stub({
    create: async input => ({ ...input, id: "entry", deletedAt: null, ...timestamps }),
  }));
  const saved = await service.create({ accountId: "cash", transactionId: "tx", amount: "-5" });
  assert.deepEqual(saved, { ...row.entry, updatedAt: now, deletedAt: null });
});

test("non-transfer ledger rows expose categories and hide transfer-only fields", async () => {
  const service = new LedgerEntryService(stub({
    list: async (...args) => {
      assert.deepEqual(args, ["user", 10, 20]);
      return { items: [row, { ...row, category: null }], total: 22 };
    },
  }));
  const { items, total } = await service.list("user", 10, 20);
  assert.equal(total, 22);
  assert.deepEqual(items[0], {
    ...row.entry, createdAt: now.toISOString(),
    account: { id: "cash", name: "Cash", currency: { id: "idr", code: "IDR", name: "Rupiah", symbol: "IDR", decimalPlaces: 0 } },
    transaction: {
      ...row.transaction, sourceAccount: null, destinationAccount: null, appliedExchangeRate: null,
      category: { id: "food", parentId: "folder", type: "expense", name: "Food" },
    },
  });
  assert.equal(items[1]?.transaction.category, null);
});

test("legacy categories without a type retain their name and parent", async () => {
  const category = { id: "food", name: "Food", parentId: "folder" };
  const service = new LedgerEntryService(stub({
    list: async () => ({ items: [{ ...row, category: { ...category, categoryType: null } }], total: 1 }),
  }));
  const { items } = await service.list("user", 10, 0);
  assert.deepEqual(items[0]?.transaction.category, category);
});

test("transfer ledger includes the rate and both accounts, tolerating a deleted destination", async () => {
  const transfer: LedgerEntryRow = {
    ...row, category: null,
    transaction: { ...row.transaction, type: "transfer", appliedExchangeRate: "0.0001", destinationAmount: "1" },
    sourceAccount: row.account, sourceCurrency: row.currency,
    destinationAccount: { id: "bank", name: "Bank", currency_code: "USD" },
    destinationCurrency: { id: "usd", name: "Dollar", symbol: "$", decimalPlaces: null },
  };
  const service = new LedgerEntryService(stub({
    list: async () => ({ items: [transfer, { ...transfer, destinationAccount: null, destinationCurrency: null }], total: 2 }),
  }));
  const { items } = await service.list("user", 10, 0);
  const tx = items[0]?.transaction;
  assert.deepEqual(tx?.sourceAccount, items[0]?.account);
  assert.deepEqual(tx?.destinationAccount?.currency, { id: "usd", name: "Dollar", code: "USD", symbol: "$", decimalPlaces: 2 });
  assert.equal(tx?.appliedExchangeRate, "0.0001");
  assert.equal(tx?.destinationAmount, "1");
  assert.equal(items[1]?.transaction.destinationAccount, null);
});
