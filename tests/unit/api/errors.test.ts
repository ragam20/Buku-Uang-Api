import assert from "node:assert/strict";
import { test } from "node:test";
import { DrizzleQueryError } from "drizzle-orm";
import { DatabaseError } from "pg";
import { ZodError } from "zod";
import { env } from "../../../src/config/env.js";
import { HttpException } from "../../../src/exceptions/http.execption.js";
import type { ApiErrorResponse } from "../../../src/responses/base.response.js";
import { http } from "./http.js";

// The middleware determines production mode once when imported.
const previous = env.APP_ENV;
env.APP_ENV = "production";
const { errorMiddleware } = await import("../../../src/middlewares/error.middleware.js");
env.APP_ENV = previous;

function respond(error: unknown, status: number) {
  const { req, res, next, bodies } = http();
  errorMiddleware(error, req, res, next);
  assert.equal(res.statusCode, status);
  assert.equal(bodies.length, 1);
  const response = bodies[0] as ApiErrorResponse;
  assert.equal(response.success, false);
  assert.ok(!Object.hasOwn(response, "stack"));
  return response.errorInfo;
}

test("HTTP exceptions preserve the domain message and expose a standard error code", () => {
  assert.deepEqual(respond(new HttpException(409, "Duplicate budget"), 409), {
    code: "CONFLICT", message: "Duplicate budget", details: [],
  });
});

test("validation groups issues by field and uses the first problem as the response message", () => {
  const error = new ZodError([
    { code: "custom", path: ["amount"], message: "Invalid amount" },
    { code: "custom", path: ["amount"], message: "Too small" },
    { code: "custom", path: ["categories", 0], message: "Missing" },
  ]);
  assert.deepEqual(respond(error, 400), {
    code: "BAD_REQUEST", message: "Invalid amount", details: [
      { field: "amount", messages: ["Invalid amount", "Too small"] },
      { field: "categories.0", messages: ["Missing"] },
    ],
  });
});

test("body parser failures and unknown production errors omit internal details", () => {
  for (const [type, status, message] of [
    ["entity.parse.failed", 400, "Invalid JSON body"],
    ["entity.too.large", 413, "Request body too large"],
    ["other", 500, "Internal Server Error"],
  ] as const) {
    assert.equal(respond(Object.assign(new Error("private details"), { type }), status).message, message);
  }
});

test("after headers are sent errors are forwarded without sending a second response", () => {
  const { req, res, next, forwarded, bodies } = http();
  res.headersSent = true;
  const error = new Error("late failure");
  errorMiddleware(error, req, res, next);
  assert.deepEqual(forwarded, [error]);
  assert.deepEqual(bodies, []);
});

for (const [code, table, constraint, status, apiCode] of [
  ["23505", "users", "users_username_unique", 409, "USERNAME_ALREADY_IN_USE"],
  ["23505", "users", "users_email_unique", 409, "EMAIL_ALREADY_IN_USE"],
  ["23505", "currencies", "currencies_code_unique", 409, "CURRENCY_CODE_ALREADY_IN_USE"],
  ["23505", "exchange_rates", "exchange_rates_pair_idx", 409, "EXCHANGE_RATE_PAIR_ALREADY_EXISTS"],
  ["23505", "user_settings", "user_settings_user_id_unique", 409, "USER_SETTINGS_ALREADY_EXIST"],
  ["23503", "user_settings", "user_settings_base_currency_currencies_code_fk", 400, "UNSUPPORTED_CURRENCY_CODE"],
  ["23505", "auth_providers", "auth_providers_identity_unique", 409, "AUTH_PROVIDER_IDENTITY_ALREADY_LINKED"],
  ["23505", "auth_providers", "auth_providers_user_provider_unique", 409, "AUTH_PROVIDER_ALREADY_LINKED"],
  ["23514", "accounts", "accounts_initial_balance_non_negative", 422, "ACCOUNT_INITIAL_BALANCE_NEGATIVE"],
  ["23514", "budgets", "budget_amount_positive", 422, "BUDGET_AMOUNT_NOT_POSITIVE"],
  ["23514", "exchange_rates", "exchange_rates_positive_rate", 422, "EXCHANGE_RATE_NOT_POSITIVE"],
  ["23514", "transactions", "transaction_amount_positive", 422, "TRANSACTION_AMOUNT_NOT_POSITIVE"],
  ["23514", "transactions", "transaction_destination_amount_positive", 422, "TRANSACTION_DESTINATION_AMOUNT_NOT_POSITIVE"],
  ["23514", "transactions", "transactions_no_self_reference", 422, "TRANSACTION_CANNOT_REFERENCE_ITSELF"],
  ["23514", "transactions", "transactions_different_accounts", 422, "TRANSACTION_TRANSFER_ACCOUNTS_MUST_DIFFER"],
  ["23514", "transactions", "transactions_exchange_rate_positive", 422, "TRANSACTION_EXCHANGE_RATE_NOT_POSITIVE"],
  ["23505", "users", "users_pkey", 409, "RECORD_ALREADY_EXISTS"],
  ["23503", "transactions", "unknown", 409, "RELATED_RECORD_CONFLICT"],
  ["23502", "users", "unknown", 422, "REQUIRED_FIELD_MISSING"],
  ["99999", "users", "unknown", 500, "INTERNAL_SERVER_ERROR"],
] as const) {
  test(`database failures expose ${apiCode} without SQL details`, () => {
    const cause = Object.assign(new DatabaseError("private details", 0, "error"), { code, table, constraint });
    const wrapped = new DrizzleQueryError("private query", [], cause);
    const result = respond(wrapped, status);
    assert.equal(result.code, apiCode);
    assert.doesNotMatch(JSON.stringify(result), /private/);
    assert.deepEqual(respond(cause, status), result);
  });
}
