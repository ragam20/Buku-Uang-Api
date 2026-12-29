import assert from "node:assert/strict";
import { test } from "node:test";
import { AccountService } from "../../../src/services/account.service.js";
import type { Account, AccountCurrency } from "../../../src/types/account.types.js";
import { stub, timestamps } from "../helpers.js";

const account: Account = {
  id: "cash", userId: "user", name: "Cash", currency_code: "IDR", initialBalance: "0", currentBalance: "120",
  account_type_id: null, deletedAt: null, ...timestamps,
};
const currency: AccountCurrency = { id: "r", name: "Rupiah", symbol: "Rp", decimalPlaces: 0 };

test("a new account starts with matching opening and current balances", async () => {
  const service = new AccountService(stub({
    findCurrency: async code => code === "IDR" ? currency : undefined,
    create: async input => {
      assert.deepEqual(input, { userId: "user", name: "Cash", currency_code: "IDR", initialBalance: "50", currentBalance: "50" });
      return { ...account, ...input };
    },
  }));
  const input = { name: "Cash", balance: "50", currencyCode: "IDR" };
  assert.deepEqual(await service.create("user", input), {
    id: "cash", name: "Cash", balance: "50", currency: { ...currency, code: "IDR" },
  });
  await assert.rejects(service.create("user", { ...input, currencyCode: "XXX" }), { status: 400 });
});

test("account list preserves filters and totals and falls back to currency codes and local precision", async () => {
  const service = new AccountService(stub({
    list: async (...args) => {
      assert.deepEqual(args, ["user", 2, 4, "desc", "cash"]);
      const items = ["IDR", "USD"].map(code => ({
        account: { ...account, currency_code: code }, currency: { ...currency, symbol: null, decimalPlaces: null },
      }));
      return { items, total: 7 };
    },
  }));
  const { items, total } = await service.list("user", 2, 4, "desc", "cash");
  assert.equal(total, 7);
  assert.deepEqual(items.map(({ currency: c }) => [c.symbol, c.decimalPlaces]), [["IDR", 0], ["USD", 2]]);
});

test("account detail exposes the current balance and preserves explicit currency metadata", async () => {
  const service = new AccountService(stub({ findByIdWithCurrency: async () => ({ account, currency }) }));
  assert.deepEqual(await service.findById("user", "cash"), {
    id: "cash", name: "Cash", balance: "120", currency: { ...currency, code: "IDR" },
  });
});

test("updating a balance changes only the current balance and allows negative values", async () => {
  const service = new AccountService(stub({
    update: async (userId, id, changes) => {
      assert.deepEqual([userId, id, changes], ["user", "cash", { name: "Bank", currentBalance: "-5" }]);
      return { account: { ...account, name: "Bank", currentBalance: "-5" }, currency };
    },
  }));
  const result = await service.update("user", "cash", { name: "Bank", balance: "-5" });
  assert.equal(result.balance, "-5");
  assert.equal(result.name, "Bank");
});

test("missing or unowned accounts cannot be read, edited or deleted", async () => {
  const service = new AccountService(stub({
    findByIdWithCurrency: async () => undefined,
    update: async () => undefined,
    delete: async (userId, id) => userId === "user" && id === "cash",
  }));
  await assert.rejects(service.findById("other", "cash"), { status: 404 });
  await assert.rejects(service.update("other", "cash", { balance: "100" }), { status: 404 });
  await assert.rejects(service.delete("other", "cash"), { status: 404 });
  await service.delete("user", "cash");
});
