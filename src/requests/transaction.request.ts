import * as z from "zod";
import { transactionTypeEnum } from "../db/schema/transaction_types.js";

const maxTransactionAmount = 1_000_000_000;
const maxAmountMessage = `Amount must be at most ${maxTransactionAmount}`;
const amountNumber = z.number().positive().max(maxTransactionAmount, maxAmountMessage);

export const commonFields = z.object({
  name: z.string().trim().min(1).max(100)
    .refine((name) => !name.includes("\0"), "Name must not contain null characters"),
  date: z.iso.date(),
  description: z.string().trim().max(255)
    .refine((description) => !description.includes("\0"), "Description must not contain null characters")
    .optional(),
});


// Decimal strings allow up to 15 whole digits and 18 fractional digits. At least one digit must be nonzero.
const exchangeRate = z.union([
  z.number().positive(),
  z.string().trim().regex(/^(?:\d{1,15}(?:\.\d{0,18})?|\.\d{1,18})$/).regex(/[1-9]/),
]);

const snapshotRate = exchangeRate.refine((rate) => {
  if (typeof rate === "string") return true;
  const [coefficient, exponent = "0"] = String(rate).split("e");
  const fractionLength = coefficient!.split(".")[1]?.length ?? 0;
  return rate < 1e15 && fractionLength - Number(exponent) <= 18;
}, "Enter a rate with up to 15 whole digits and 18 fractional digits");

export const incomeExpenseSchema = z.object({
  ...commonFields.shape,
  type: z.enum(["income", "expense"]),
  accountId: z.uuid(),
  categoryId: z.uuid(),
  exchangeRate: snapshotRate.optional(),
  amount: amountNumber.refine(
    (amount) => /^\d{1,16}(?:\.\d{1,4})?$/.test(String(amount)),
    "Enter an amount with up to 16 whole digits and 4 fractional digits",
  ),
});

const transferAccountId = z.uuid().transform((id) => id.toLowerCase());
// Decimal strings allow up to 16 whole digits and 4 fractional digits. At least one digit must be nonzero.
const transferAmount = z.union([
  amountNumber,
  z.string().trim().regex(/^(?:\d{1,16}(?:\.\d{0,4})?|\.\d{1,4})$/).regex(/[1-9]/)
    .refine((amount) => Number(amount) <= maxTransactionAmount, maxAmountMessage),
]);
export const transferSchema = z.object({
  ...commonFields.shape,
  type: z.literal("transfer"),
  sourceAccountId: transferAccountId,
  destinationAccountId: transferAccountId,
  amount: transferAmount,
  exchangeRate: exchangeRate.optional(),
}).refine(({ sourceAccountId, destinationAccountId }) =>
  sourceAccountId !== destinationAccountId, { path: ["destinationAccountId"], message: "Choose a different account" }
);

export const createTransactionRequest = z.discriminatedUnion(
  "type",
  [incomeExpenseSchema, transferSchema],
);

export const updateTransactionRequest = z.strictObject({
  exchangeRate: snapshotRate.optional(),
  name: commonFields.shape.name.optional(),
  description: commonFields.shape.description.unwrap().nullable().optional(),
  date: commonFields.shape.date.refine((date) => !date.startsWith("0000-"), "Year must be at least 0001")
    .refine((date) => date <= new Date().toISOString().slice(0, 10), "Date must not be in the future")
    .optional(),
  categoryId: transferAccountId.nullable().optional(),
  accountId: transferAccountId.optional(),
  sourceAccountId: transferAccountId.optional(),
  destinationAccountId: transferAccountId.optional(),
  amount: z.string().trim()
    .regex(/^(?:\d{1,16}(?:\.\d{0,4})?|\.\d{1,4})$/, "Enter a positive decimal amount with up to 4 fractional digits")
    .regex(/[1-9]/, "Amount must be greater than zero")
    .refine((amount) => {
      const [whole = "", fraction = ""] = amount.split(".");
      const digits = whole.replace(/^0+/, "");
      return digits.length < 10 || (digits === "1000000000" && !/[1-9]/.test(fraction));
    }, maxAmountMessage)
    .optional(),
});

export type UpdateTransactionInput = z.infer<typeof updateTransactionRequest>;

const transactionTypeName = z.enum(transactionTypeEnum.enumValues);
export const transactionTypeWithoutBalanceAdjustment = transactionTypeName.exclude(["balance_adjustment"]);

const transactionQueryDate = z.iso.date()
  .refine((date) => !date.startsWith("0000-"), "Year must be at least 0001");

export const listTransactionQuerySchema = z.object({
  search: z.string().trim().refine((search) => !search.includes("\0"), "search must not contain null charachters").optional(),
  activeDate: transactionQueryDate.optional(),
  sortBy: z.enum(["asc", "desc"]).optional(),
  type: transactionTypeName.optional(),
});

export type ListTransactionInput = z.infer<typeof listTransactionQuerySchema>;

export const transactionSummaryQuerySchema = z.object({
  date: transactionQueryDate,
});

export const transactionParamsSchema = z.object({
  id: z.uuid(),
});
