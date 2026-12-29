import assert from "node:assert/strict";
import { test } from "node:test";
import { CategoryService } from "../../../src/services/category.service.js";
import type { Category } from "../../../src/types/category.types.js";
import { stub, timestamps } from "../helpers.js";

const folder: Category = {
  id: "folder", userId: "user", name: "Needs", parentId: null, categoryType: null, deletedAt: null, ...timestamps,
};
const food: Category = { ...folder, id: "food", name: "Food", parentId: "folder", categoryType: "expense" };

test("category types have readable labels and retain their stored values", () => {
  const service = new CategoryService(stub({ getTypes: () => ["expense", "income"] }));
  assert.deepEqual(service.getTypes(), [{ label: "Expense", value: "expense" }, { label: "Income", value: "income" }]);
});

test("folders have neither parent nor type and children require an owned folder", async () => {
  const service = new CategoryService(stub({
    create: async input => {
      if (input.parentId === "other") return undefined;
      assert.equal(input.userId, "user");
      return { ...folder, id: input.parentId ? "food" : "folder", ...input };
    },
  }));
  assert.deepEqual(await service.create("user", { name: "Needs" }), { id: "folder", name: "Needs", parentId: null });
  const child = { name: "Food", parentId: "folder", type: "expense" } as const;
  assert.deepEqual(await service.create("user", child), { id: "food", ...child });
  await assert.rejects(service.create("user", { ...child, parentId: "other" }), { status: 404 });
});

test("folder pagination groups only typed children with a visible parent and keeps empty folders", async () => {
  const service = new CategoryService(stub({
    list: async (...args) => {
      assert.deepEqual(args, ["user", 2, 0, { type: "expense" }]);
      return {
        folders: [folder, { ...folder, id: "empty" }],
        children: [
          { ...food, type: "expense" }, { ...food, type: null }, { ...food, type: "expense", parentId: "other" },
          { ...food, type: "expense", parentId: null },
        ],
        total: 3,
      };
    },
  }));
  assert.deepEqual(await service.list("user", 2, 0, { type: "expense" }), {
    items: [
      { id: "folder", name: "Needs", parentId: null, children: [{ id: "food", name: "Food", parentId: "folder", type: "expense" }] },
      { id: "empty", name: "Needs", parentId: null, children: [] },
    ],
    total: 3,
  });
});

test("only child categories can change type while folders can be renamed", async () => {
  const service = new CategoryService(stub({
    findById: async (_, id) => [folder, food].find(row => row.id === id),
    update: async (_, id, { name, categoryType }) => {
      const row = [folder, food].find(item => item.id === id);
      return row && { ...row, name: name ?? row.name, categoryType: categoryType ?? row.categoryType };
    },
  }));
  assert.equal((await service.update("user", "food", { type: "income" })).type, "income");
  assert.equal((await service.update("user", "folder", { name: "Daily" })).name, "Daily");
  await assert.rejects(service.update("user", "folder", { type: "income" }), { status: 400 });
  await assert.rejects(service.update("user", "missing", { type: "income" }), { status: 404 });
  await assert.rejects(service.update("user", "missing", { name: "New" }), { status: 404 });
});

test("deletion distinguishes missing categories from conflicting ownership", async () => {
  const service = new CategoryService(stub({
    delete: async (_, id) => id === "food" ? "deleted" : id === "folder" ? "ownership-conflict" : "not-found",
  }));
  await service.delete("user", "food");
  await assert.rejects(service.delete("user", "folder"), { status: 409 });
  await assert.rejects(service.delete("user", "missing"), { status: 404 });
});
