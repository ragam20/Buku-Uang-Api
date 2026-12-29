import assert from "node:assert/strict";
import { test } from "node:test";
import { BudgetService } from "../../../src/services/budget.service.js";
import type { BudgetWithMetrics } from "../../../src/types/budget.types.js";
import { now, stub, timestamps } from "../helpers.js";

const input = {
  name: "Daily needs", amount: "250000", currency: "IDR", scope: "overall" as const, categoryIds: [],
  startDate: "2024-02-01", periodType: "monthly" as const,
};

for (const [periodType, startDate, endDate] of [
  ["weekly", "2024-12-28", "2025-01-03"],
  ["monthly", "2024-02-01", "2024-02-29"],
  ["monthly", "2024-01-31", "2024-02-29"],
  ["monthly", "2023-01-31", "2023-02-28"],
  ["monthly", "2023-12-15", "2024-01-14"],
  ["yearly", "2024-02-29", "2025-02-28"],
  ["yearly", "2023-03-01", "2024-02-29"],
] as const) {
  test(`${periodType} budget starting ${startDate} ends on ${endDate} inclusive`, async () => {
    const service = new BudgetService(stub({
      create: async budget => ({ ...budget, id: "budget", ...timestamps }),
    }));
    const created = await service.create("user", { ...input, periodType, startDate });
    assert.equal(created.endDate, endDate);
    assert.equal(created.createdAt, now.toISOString());
    assert.equal(created.description, null);
    assert.ok(!Object.hasOwn(created, "userId"));
  });
}

test("custom category budgets preserve the explicit end date and sort a copy of category IDs", async () => {
  const service = new BudgetService(stub({
    create: async (budget, ids) => {
      assert.deepEqual(ids, ["a", "b"]);
      assert.equal(budget.userId, "user");
      return { ...budget, id: "budget", ...timestamps };
    },
  }));
  const categoryIds = ["b", "a"];
  const created = await service.create("user", {
    ...input, scope: "category", categoryIds, periodType: "custom", endDate: "2024-02-03", description: "Two categories",
  });
  assert.deepEqual(categoryIds, ["b", "a"]);
  assert.deepEqual(created.categoryIds, ["a", "b"]);
  assert.equal(created.endDate, "2024-02-03");
  assert.equal(created.description, "Two categories");
});

test("a computed end date outside the supported calendar is rejected", async () => {
  await assert.rejects(new BudgetService(stub()).create("user", { ...input, startDate: "9999-12-31" }), {
    status: 400, message: /9999/,
  });
});

for (const [reason, status] of [["duplicate", 409], ["unsupported-currency", 400], ["invalid-categories", 400]] as const) {
  test(`budget creation rejects ${reason}`, async () => {
    const service = new BudgetService(stub({ create: async () => reason }));
    await assert.rejects(service.create("user", input), { status });
  });
}

test("list and detail derive the local day and preserve incomplete financial metrics", async t => {
  const format = Intl.DateTimeFormat.prototype.formatToParts;
  t.mock.method(Intl.DateTimeFormat.prototype, "formatToParts", function (this: Intl.DateTimeFormat) {
    return format.call(this, now);
  });
  const budget: BudgetWithMetrics = {
    ...input, id: "budget", description: null, endDate: "2024-02-29", status: "active", financialStatus: "warning",
    spentAmount: "200000", remainingAmount: "50000", usagePercentage: "80", daysRemaining: 1,
    dailyRemainingAllowance: "50000", calculationComplete: false, ...timestamps,
  };
  const service = new BudgetService(stub({
    list: async (...args) => {
      assert.deepEqual(args, ["user", 5, 0, "2024-02-29", { financialStatus: "warning" }]);
      return { items: [budget], total: 6 };
    },
    findById: async (...args) => {
      assert.deepEqual(args, ["user", "budget", "2024-03-01"]);
      return { ...budget, status: "completed", dailyRemainingAllowance: null, daysRemaining: 0 };
    },
  }));
  const { items, total } = await service.list("user", 5, 0, { timezone: "UTC", financialStatus: "warning" });
  assert.equal(total, 6);
  assert.deepEqual(items, [{ ...budget, createdAt: now.toISOString(), updatedAt: now.toISOString() }]);
  const detail = await service.findById("user", "budget", "Asia/Jakarta");
  assert.equal(detail.status, "completed");
  assert.equal(detail.dailyRemainingAllowance, null);
  assert.equal(detail.calculationComplete, false);
});

test("budgets can only be viewed and deleted by their owner", async () => {
  const service = new BudgetService(stub({
    findById: async () => undefined,
    delete: async (userId, id) => userId === "user" && id === "budget",
  }));
  await assert.rejects(service.findById("other", "budget", "UTC"), { status: 404 });
  await assert.rejects(service.delete("other", "budget"), { status: 404 });
  await service.delete("user", "budget");
});
