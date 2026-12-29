import assert from "node:assert/strict";
import { test } from "node:test";
import { AnalyticsService } from "../../../src/services/analytics.service.js";
import { settings, stub } from "../helpers.js";

const range = { userId: "user", start: "2024-02-01", end: "2024-03-01" };
const users = {
  getSettings: async (id: string) => {
    assert.equal(id, range.userId);
    return settings;
  },
};

test("income and expense trends use the user's currency and expose only daily amounts", async () => {
  const day = { start: "2024-02-15", income: "12500", expense: "12.05" };
  const service = new AnalyticsService(stub({
    findDailyIncomeExpense: async (...args) => {
      assert.deepEqual(args, ["user", range.start, range.end, "IDR"]);
      return [{ ...day, missingSourceCurrency: null }];
    },
  }), stub(users));
  assert.deepEqual(await service.getIncomeExpenseTrend(range), [day]);
});

test("category breakdown selects the requested type and exposes the base currency", async () => {
  const category = { id: "food", name: "Food", amount: "17.55" };
  const service = new AnalyticsService(stub({
    findCategoryBreakdown: async (...args) => {
      assert.deepEqual(args, ["user", range.start, range.end, "expense", "IDR"]);
      return [{ ...category, missingSourceCurrency: null }];
    },
  }), stub(users));
  assert.deepEqual(await service.getCategoryBreakdown({ ...range, type: "expense" }), {
    currency: "IDR", categories: [category],
  });
});

test("empty periods have no trend or category rows", async () => {
  const service = new AnalyticsService(stub({
    findDailyIncomeExpense: async () => [], findCategoryBreakdown: async () => [],
  }), stub(users));
  assert.deepEqual(await service.getIncomeExpenseTrend(range), []);
  assert.deepEqual(await service.getCategoryBreakdown({ ...range, type: "income" }), { currency: "IDR", categories: [] });
});

test("missing historical rates reject partial analytics and identify the unavailable pair", async () => {
  const service = new AnalyticsService(stub({
    findDailyIncomeExpense: async () => [
      { start: range.start, income: "10", expense: "3", missingSourceCurrency: null },
      { start: "2024-02-02", income: "0", expense: "0", missingSourceCurrency: "USD" },
    ],
    findCategoryBreakdown: async () => [{ id: "food", name: "Food", amount: "0", missingSourceCurrency: "EUR" }],
  }), stub(users));
  await assert.rejects(service.getIncomeExpenseTrend(range), { status: 503, message: /USD to IDR on 2024-02-02/ });
  await assert.rejects(service.getCategoryBreakdown({ ...range, type: "expense" }), { status: 503, message: /EUR to IDR/ });
});
