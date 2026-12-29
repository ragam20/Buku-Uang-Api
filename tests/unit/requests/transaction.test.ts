import assert from "node:assert/strict";
import { test } from "node:test";
import { ZodError } from "zod";
import {
  createTransactionRequest, listTransactionQuerySchema, transactionParamsSchema,
  transactionSummaryQuerySchema, updateTransactionRequest,
} from "../../../src/requests/transaction.request.js";

const cash = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const bank = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const date = "2024-02-29";
const expense = { type: "expense", name: "Lunch", date, accountId: cash, categoryId: bank, amount: 1 };
const transfer = { type: "transfer", name: "Deposit", date, sourceAccountId: cash, destinationAccountId: bank, amount: "1" };

test("income and expense require positive amounts with at most four decimal places and a category", () => {
  for (const type of ["income", "expense"]) {
    for (const amount of [0.0001, 1_000_000_000]) {
      assert.equal(createTransactionRequest.parse({ ...expense, type, amount }).amount, amount);
    }
    for (const amount of [-1, 0, 0.00001, 1_000_000_001, "1"]) {
      assert.throws(() => createTransactionRequest.parse({ ...expense, type, amount }), ZodError);
    }
  }
  assert.throws(() => createTransactionRequest.parse({ ...expense, categoryId: null }), ZodError);
  assert.throws(() => createTransactionRequest.parse({ ...expense, accountId: "invalid" }), ZodError);
  assert.throws(() => createTransactionRequest.parse({ ...expense, type: "balance_adjustment" }), ZodError);
});

test("transaction text is trimmed, bounded and cannot contain null bytes", () => {
  const result = createTransactionRequest.parse({ ...expense, name: " Meal ", description: " Dinner " });
  assert.equal(result.name, "Meal");
  assert.equal(result.description, "Dinner");
  for (const fields of [
    { name: " " }, { name: "a".repeat(101) }, { name: "a\0" }, { description: "x".repeat(256) }, { description: "\0" },
  ]) {
    assert.throws(() => createTransactionRequest.parse({ ...expense, ...fields }), ZodError);
  }
});

test("snapshot rate limits apply to both numeric and decimal string inputs", () => {
  for (const exchangeRate of [0.0125, 1e-18, "999999999999999.123456789012345678"]) {
    assert.equal(createTransactionRequest.parse({ ...expense, exchangeRate }).exchangeRate, exchangeRate);
    assert.equal(updateTransactionRequest.parse({ exchangeRate }).exchangeRate, exchangeRate);
  }
  for (const exchangeRate of [0, -2, 1e-19, 1e15, "0.000", "1000000000000000", ".0000000000000000001"]) {
    assert.throws(() => createTransactionRequest.parse({ ...expense, exchangeRate }), ZodError);
    assert.throws(() => updateTransactionRequest.parse({ exchangeRate }), ZodError);
  }
});

test("transfer accounts must differ after normalizing UUID case", () => {
  assert.throws(() => createTransactionRequest.parse({ ...transfer, destinationAccountId: cash.toUpperCase() }), ZodError);
  const result = createTransactionRequest.parse({ ...transfer, sourceAccountId: cash.toUpperCase(), amount: 1 });
  assert.equal(result.type, "transfer");
  assert.equal(result.sourceAccountId, cash);
});

test("transfer and edit decimal strings enforce the one billion cap without rounding", () => {
  for (const amount of [".0001", "1000000000.0000"]) {
    assert.equal(createTransactionRequest.parse({ ...transfer, amount }).amount, amount);
    assert.equal(updateTransactionRequest.parse({ amount }).amount, amount);
  }
  for (const amount of ["0", "-1", "1.12345", "1e3", "1000000000.0001"]) {
    assert.throws(() => createTransactionRequest.parse({ ...transfer, amount }), ZodError);
    assert.throws(() => updateTransactionRequest.parse({ amount }), ZodError);
  }
});

test("edits allow clearing nullable fields and reject future dates or immutable fields", () => {
  const values = { description: null, categoryId: null, date };
  assert.deepEqual(updateTransactionRequest.parse(values), values);
  for (const fields of [{ date: "9999-01-01" }, { date: "0000-01-01" }, { type: "income" }, { accountId: null }]) {
    assert.throws(() => updateTransactionRequest.parse(fields), ZodError);
  }
});

test("transaction queries validate dates, identifiers, ordering and search terms", () => {
  const filters = { activeDate: date, type: "balance_adjustment", sortBy: "desc", search: "Cash" };
  assert.deepEqual(listTransactionQuerySchema.parse({ ...filters, search: " Cash " }), filters);
  assert.deepEqual(transactionSummaryQuerySchema.parse({ date }), { date });
  for (const invalid of ["2023-02-29", "0000-01-01", "today"]) {
    assert.throws(() => listTransactionQuerySchema.parse({ activeDate: invalid }), ZodError);
    assert.throws(() => transactionSummaryQuerySchema.parse({ date: invalid }), ZodError);
  }
  assert.throws(() => listTransactionQuerySchema.parse({ search: "\0" }), ZodError);
  assert.throws(() => listTransactionQuerySchema.parse({ sortBy: "date" }), ZodError);
  assert.throws(() => transactionParamsSchema.parse({ id: "invalid" }), ZodError);
});
