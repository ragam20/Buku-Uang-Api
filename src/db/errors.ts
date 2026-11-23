import { DrizzleQueryError } from "drizzle-orm";
import { DatabaseError } from "pg";
import type { ErrorInfo } from "../responses/base.response.js";

const constraintErrors = new Map<string, {
  status: number;
  code: string;
  fields: string[];
  message: string;
}>([
  ["23505:users:users_username_unique", {
    status: 409,
    code: "USERNAME_ALREADY_IN_USE",
    fields: ["username"],
    message: "This username is already in use.",
  }],
  ["23505:users:users_email_unique", {
    status: 409,
    code: "EMAIL_ALREADY_IN_USE",
    fields: ["email"],
    message: "This email is already in use.",
  }],
  ["23505:currencies:currencies_code_unique", {
    status: 409,
    code: "CURRENCY_CODE_ALREADY_IN_USE",
    fields: ["code"],
    message: "This currency code is already in use.",
  }],
  ["23505:user_settings:user_settings_user_id_unique", {
    status: 409,
    code: "USER_SETTINGS_ALREADY_EXIST",
    fields: [],
    message: "User settings already exist.",
  }],
  ["23503:user_settings:user_settings_base_currency_currencies_code_fk", {
    status: 400,
    code: "UNSUPPORTED_CURRENCY_CODE",
    fields: ["baseCurrency"],
    message: "Unsupported currency code.",
  }],
  ["23505:exchange_rates:exchange_rates_pair_idx", {
    status: 409,
    code: "EXCHANGE_RATE_PAIR_ALREADY_EXISTS",
    fields: ["base", "quote"],
    message: "An exchange rate already exists for this currency pair.",
  }],
  ["23505:auth_providers:auth_providers_identity_unique", {
    status: 409,
    code: "AUTH_PROVIDER_IDENTITY_ALREADY_LINKED",
    fields: [],
    message: "This sign-in identity is already linked to an account.",
  }],
  ["23505:auth_providers:auth_providers_user_provider_unique", {
    status: 409,
    code: "AUTH_PROVIDER_ALREADY_LINKED",
    fields: [],
    message: "This account already has a sign-in identity for this provider.",
  }],
  ["23514:accounts:accounts_initial_balance_non_negative", {
    status: 422,
    code: "ACCOUNT_INITIAL_BALANCE_NEGATIVE",
    fields: ["balance"],
    message: "Initial balance must be zero or greater.",
  }],
  ["23514:budgets:budget_limit_must_greater_than_zero", {
    status: 422,
    code: "BUDGET_LIMIT_NOT_POSITIVE",
    fields: ["limit"],
    message: "Budget limit must be greater than zero.",
  }],
  ["23514:exchange_rates:exchange_rates_positive_rate", {
    status: 422,
    code: "EXCHANGE_RATE_NOT_POSITIVE",
    fields: ["rate"],
    message: "Exchange rate must be greater than zero.",
  }],
  ["23514:transactions:transaction_amount_positive", {
    status: 422,
    code: "TRANSACTION_AMOUNT_NOT_POSITIVE",
    fields: ["amount"],
    message: "Amount must be greater than zero.",
  }],
  ["23514:transactions:transaction_destination_amount_positive", {
    status: 422,
    code: "TRANSACTION_DESTINATION_AMOUNT_NOT_POSITIVE",
    fields: ["destinationAmount"],
    message: "Destination amount must be greater than zero.",
  }],
  ["23514:transactions:transactions_different_accounts", {
    status: 422,
    code: "TRANSACTION_TRANSFER_ACCOUNTS_MUST_DIFFER",
    fields: ["sourceAccountId", "destinationAccountId"],
    message: "Choose different source and destination accounts.",
  }],
  ["23514:transactions:transactions_exchange_rate_positive", {
    status: 422,
    code: "TRANSACTION_EXCHANGE_RATE_NOT_POSITIVE",
    fields: ["appliedExchangeRate"],
    message: "Applied exchange rate must be greater than zero.",
  }],
  ["23514:transactions:transactions_no_self_reference", {
    status: 422,
    code: "TRANSACTION_CANNOT_REFERENCE_ITSELF",
    fields: ["relatedTransferId"],
    message: "A transaction cannot reference itself.",
  }],
  ["23503", {
    status: 409,
    code: "RELATED_RECORD_CONFLICT",
    fields: [],
    message: "A related record is missing or still in use.",
  }],
  ["23502", {
    status: 422,
    code: "REQUIRED_FIELD_MISSING",
    fields: [],
    message: "A required value is missing.",
  }],
  ["23505:primary_key", {
    status: 409,
    code: "RECORD_ALREADY_EXISTS",
    fields: [],
    message: "A record with this ID already exists.",
  }],
]);

export function getDatabaseErrorResponse(
  error: unknown,
): { status: number; errorInfo: ErrorInfo } | undefined {
  const isQueryError = error instanceof DrizzleQueryError;
  const cause = isQueryError ? error.cause : error;

  if (cause instanceof DatabaseError) {
    const { code: sqlState, table, constraint } = cause;
    const isPrimaryKey = sqlState === "23505"
      && table !== undefined
      && constraint === `${table}_pkey`;
    const key = isPrimaryKey ? "23505:primary_key" : `${sqlState}:${table}:${constraint}`;
    const violation = constraintErrors.get(key) ?? constraintErrors.get(sqlState ?? "");

    if (violation) {
      const { status, code, fields, message } = violation;
      return {
        status,
        errorInfo: {
          code,
          message,
          details: fields.map((field) => ({ field, messages: [message] })),
        },
      };
    }
  } else if (!isQueryError) {
    return undefined;
  }

  return {
    status: 500,
    errorInfo: {
      code: "INTERNAL_SERVER_ERROR",
      message: "Internal Server Error",
      details: [],
    },
  };
}
