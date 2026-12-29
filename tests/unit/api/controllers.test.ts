import assert from "node:assert/strict";
import { test } from "node:test";
import { ZodError } from "zod";
import { AccountController } from "../../../src/controllers/account.controller.js";
import { TransactionController } from "../../../src/controllers/transaction.controller.js";
import { UserController } from "../../../src/controllers/user.controller.js";
import { noStore } from "../../../src/middlewares/nostore.middleware.js";
import { getPaginationMeta, parsePagination } from "../../../src/utils/http.utils.js";
import { now, stub } from "../helpers.js";
import { http, successData } from "./http.js";

test("pagination defaults to the first page and checks limit and safe offset bounds", () => {
  assert.deepEqual(parsePagination({}, 5), { page: 1, limit: 5, offset: 0 });
  assert.deepEqual(parsePagination({ page: "3", limit: "100" }, 5), { page: 3, limit: 100, offset: 200 });
  for (const query of [
    { page: "0" }, { page: "-1" }, { limit: "0" }, { limit: "101" }, { limit: "1.5" },
    { page: "9007199254740991", limit: "2" },
  ]) {
    assert.throws(() => parsePagination(query, 5), ZodError);
  }
});

test("pagination reports navigation correctly on empty and partially filled last pages", () => {
  assert.deepEqual(getPaginationMeta({ page: 1, limit: 5 }, 0), {
    page: 1, limit: 5, total: 0, totalPages: 0, hasPreviousPage: false, hasNextPage: false,
  });
  assert.deepEqual(getPaginationMeta({ page: 3, limit: 5 }, 11), {
    page: 3, limit: 5, total: 11, totalPages: 3, hasPreviousPage: true, hasNextPage: false,
  });
});

test("account list uses the authenticated owner, normalized filters and page metadata", async () => {
  for (const [sortBy, order] of [["name", "asc"], ["desc", "desc"]]) {
    const controller = new AccountController(stub({
      list: async (...args) => {
        assert.deepEqual(args, ["owner", 5, 5, order, "Cash"]);
        return { items: [], total: 11 };
      },
    }));
    const { req, res, next, bodies } = http({ query: { page: "2", search: " Cash ", sortBy, userId: "other" } });
    res.locals.userId = "owner";
    await controller.list(req, res, next);
    assert.deepEqual(successData(bodies), []);
    const [body] = bodies;
    assert.ok(body && typeof body === "object" && "meta" in body);
    assert.deepEqual(body.meta, {
      pagination: { page: 2, limit: 5, total: 11, totalPages: 3, hasNextPage: true, hasPreviousPage: true },
    });
  }
});

test("onboarding returns 201 only on first completion and 200 on repeat", async () => {
  const profile = {
    user: {
      id: "owner", firstName: "Ayu", lastName: null, username: null, email: null, imgUrl: null,
      onboardingAt: now.toISOString(), emailVerifiedAt: null, createdAt: now.toISOString(), updatedAt: now.toISOString(),
    },
    userSettings: [],
  };
  for (const created of [true, false]) {
    const controller = new UserController(stub({
      onboarding: async (userId, input) => {
        assert.equal(userId, "owner");
        assert.deepEqual(input, { firstName: "Ayu", lastname: null });
        return { created, profile };
      },
    }));
    const { req, res, next, bodies } = http({ body: { firstName: " Ayu " } });
    res.locals.userId = "owner";
    await controller.onboarding(req, res, next);
    assert.equal(res.statusCode, created ? 201 : 200);
    assert.deepEqual(successData(bodies), profile);
  }
});

test("user settings cannot be edited", () => {
  const controller = new UserController(stub());
  const { req, res, next } = http();
  assert.throws(() => controller.updateSettings(req, res, next), { status: 400 });
});

test("transaction edits return 204 with no response body", async () => {
  const id = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const controller = new TransactionController(stub({
    update: async (...args) => { assert.deepEqual(args, ["owner", id, { description: null }]); },
  }));
  const { req, res, next, bodies } = http({ params: { id }, body: { description: null } });
  res.locals.userId = "owner";
  let ended = false;
  res.end = () => { ended = true; return res; };
  await controller.update(req, res, next);
  assert.equal(res.statusCode, 204);
  assert.equal(ended, true);
  assert.deepEqual(bodies, []);
});

test("authentication responses are not cached", () => {
  const { req, res, next, forwarded } = http();
  const headers: unknown[] = [];
  res.set = (...args: unknown[]) => { headers.push(args); return res; };
  noStore(req, res, next);
  assert.deepEqual(headers, [["Cache-Control", "no-store"]]);
  assert.deepEqual(forwarded, [undefined]);
});
