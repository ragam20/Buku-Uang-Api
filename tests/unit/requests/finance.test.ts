import assert from "node:assert/strict";
import { test } from "node:test";
import { ZodError } from "zod";
import { createAccountSchema, listAccountsSchema, updateAccountSchema } from "../../../src/requests/account.request.js";
import { categoryBreakdownQuery, incomeExpenseSchema } from "../../../src/requests/analytics.request.js";
import { createCategorySchema, listCategorySchema, updateCategorySchema } from "../../../src/requests/category.request.js";
import { currentExchangeRateSchema, historicalExchangeRateSchema } from "../../../src/requests/exchange-rate.request.js";

test("opening balances allow zero and only updates may use negative balances", () => {
  const input = { name: "Cash", balance: "0", currencyCode: "IDR" };
  assert.deepEqual(createAccountSchema.parse({ ...input, name: " Cash " }), input);
  assert.throws(() => createAccountSchema.parse({ ...input, balance: "-1" }), ZodError);
  assert.equal(updateAccountSchema.parse({ balance: "-9999999999999999.9999" }).balance, "-9999999999999999.9999");
  for (const balance of ["10000000000000000", "1.00001", "1e2", 10]) {
    assert.throws(() => createAccountSchema.parse({ ...input, balance }), ZodError);
    assert.throws(() => updateAccountSchema.parse({ balance }), ZodError);
  }
  assert.throws(() => updateAccountSchema.parse({}), ZodError);
  assert.throws(() => updateAccountSchema.parse({ name: "Other", currencyCode: "USD" }), ZodError);
});

test("account sort order is allowed only with name sorting", () => {
  assert.deepEqual(listAccountsSchema.parse({ sortBy: "name", sortOrder: "desc" }), { sortBy: "name", sortOrder: "desc" });
  assert.throws(() => listAccountsSchema.parse({ sortOrder: "desc" }), ZodError);
  assert.throws(() => listAccountsSchema.parse({ sortBy: "asc", sortOrder: "desc" }), ZodError);
  assert.throws(() => listAccountsSchema.parse({ search: "\0" }), ZodError);
});

test("categories need both a parent folder and a type, and folders have neither", () => {
  const name = "Work";
  const parentId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const type = "income";
  assert.deepEqual(createCategorySchema.parse({ name: " Work " }), { name });
  assert.deepEqual(createCategorySchema.parse({ name, parentId, type }), { name, parentId, type });
  assert.throws(() => createCategorySchema.parse({ name, parentId }), ZodError);
  assert.throws(() => createCategorySchema.parse({ name, type }), ZodError);
  assert.throws(() => updateCategorySchema.parse({}), ZodError);
  assert.throws(() => updateCategorySchema.parse({ name, parentId }), ZodError);
  assert.deepEqual(updateCategorySchema.parse({ type }), { type });
  assert.throws(() => listCategorySchema.parse({ type: "transfer" }), ZodError);
  assert.throws(() => listCategorySchema.parse({ search: "a\0" }), ZodError);
  assert.deepEqual(listCategorySchema.parse({ search: " Work ", type }), { search: name, type });
});

test("analytics trends require an increasing date range and exclude invalid calendar dates", () => {
  const range = { start: "2024-02-29", end: "2024-03-01" };
  assert.deepEqual(incomeExpenseSchema.parse(range), range);
  for (const start of ["0000-01-01", "2023-02-29", range.end, "2024-03-05"]) {
    assert.throws(() => incomeExpenseSchema.parse({ ...range, start }), ZodError);
  }
  assert.deepEqual(categoryBreakdownQuery.parse({ ...range, type: "expense" }), { ...range, type: "expense" });
  assert.throws(() => categoryBreakdownQuery.parse({ ...range, type: "balance_adjustment" }), ZodError);
});

test("current rates require a distinct USD/IDR pair while history accepts normalized three-letter codes", () => {
  assert.deepEqual(currentExchangeRateSchema.parse({ base: " usd ", quote: "idr" }), { base: "USD", quote: "IDR" });
  assert.throws(() => currentExchangeRateSchema.parse({ base: "usd", quote: "USD" }), ZodError);
  assert.throws(() => currentExchangeRateSchema.parse({ base: "EUR", quote: "IDR" }), ZodError);
  const pair = { base: "EUR", quote: "JPY", date: "2024-02-29" };
  assert.deepEqual(historicalExchangeRateSchema.parse({ ...pair, base: " eur " }), pair);
  assert.throws(() => historicalExchangeRateSchema.parse({ ...pair, base: "USDT" }), ZodError);
  assert.throws(() => historicalExchangeRateSchema.parse({ ...pair, date: "0000-01-01" }), ZodError);
});
