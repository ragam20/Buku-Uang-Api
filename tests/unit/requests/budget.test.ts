import assert from "node:assert/strict";
import { test } from "node:test";
import { ZodError } from "zod";
import { budgetDetailQuerySchema, createBudgetSchema, listBudgetSchema } from "../../../src/requests/budget.request.js";

const category = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const input = {
  name: "Food", scope: "overall", amount: "100", currency: "IDR", periodType: "monthly", startDate: "2024-02-01",
};

test("overall budgets default to no categories and category budgets require distinct IDs", () => {
  assert.deepEqual(createBudgetSchema.parse({ ...input, currency: " idr " }), { ...input, categoryIds: [] });
  assert.throws(() => createBudgetSchema.parse({ ...input, categoryIds: [category] }), ZodError);
  const scoped = { ...input, scope: "category" };
  assert.throws(() => createBudgetSchema.parse(scoped), ZodError);
  assert.throws(() => createBudgetSchema.parse({ ...scoped, categoryIds: [category, category.toUpperCase()] }), ZodError);
  assert.deepEqual(createBudgetSchema.parse({ ...scoped, categoryIds: [category.toUpperCase()] }).categoryIds, [category]);
});

test("only custom budgets accept an end date and a single-day period is valid", () => {
  const custom = { ...input, periodType: "custom" };
  const single = { ...custom, endDate: input.startDate };
  assert.deepEqual(createBudgetSchema.parse(single), { ...single, categoryIds: [] });
  assert.throws(() => createBudgetSchema.parse(custom), ZodError);
  assert.throws(() => createBudgetSchema.parse({ ...custom, endDate: "2024-01-31" }), ZodError);
  assert.throws(() => createBudgetSchema.parse({ ...input, endDate: "2024-02-29" }), ZodError);
});

test("budget amounts are bounded decimal strings and currency codes have three letters", () => {
  for (const amount of ["0.0001", "999999999.9999", "1000000000.0000"]) {
    assert.equal(createBudgetSchema.parse({ ...input, amount }).amount, amount);
  }
  for (const amount of ["0.0", "-1", ".00001", "1000000000.0001", "1e3", 100]) {
    assert.throws(() => createBudgetSchema.parse({ ...input, amount }), ZodError);
  }
  assert.throws(() => createBudgetSchema.parse({ ...input, currency: "12X" }), ZodError);
  assert.throws(() => createBudgetSchema.parse({ ...input, description: "a\0" }), ZodError);
});

test("budget filters use Jakarta by default and require a valid timezone and ordered date range", () => {
  assert.deepEqual(budgetDetailQuerySchema.parse({}), { timezone: "Asia/Jakarta" });
  const filters = {
    startDate: input.startDate, endDate: input.startDate, timezone: "UTC", status: "active", financialStatus: "reached",
  };
  assert.deepEqual(listBudgetSchema.parse(filters), filters);
  for (const invalid of [
    { timezone: "+07:00" }, { timezone: "Not/AZone" }, { endDate: "2024-01-31" },
    { status: "invalid" }, { financialStatus: "invalid" }, { categoryId: "not-a-uuid" }, { search: "a\0" },
  ]) {
    assert.throws(() => listBudgetSchema.parse({ ...filters, ...invalid }), ZodError);
  }
});
