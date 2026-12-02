import * as z from "zod";
import { sortOrderSchema } from "../utils/http.utils.js";

const accountName = z.string().trim().min(1).max(100)
  .refine((name) => !name.includes("\0"), "Name must not contain null characters");
const accountBalance = z.string().trim().regex(/^-?\d{1,16}(?:\.\d{1,4})?$/,
  "Enter a decimal balance with up to 16 whole digits and 4 fractional digits");

export const createAccountSchema = z.strictObject({
  name: accountName,
  balance: accountBalance.refine((balance) => !balance.startsWith("-"), "Opening balance must be zero or greater"),
  currencyCode: z.string().trim().min(1).max(5)
    .refine((code) => !code.includes("\0"), "Currency code must not contain null characters"),
});

export type CreateAccountInput = z.infer<typeof createAccountSchema>;

export const listAccountsSchema = z.object({
  sortBy: z.literal("name").optional(),
  sortOrder: sortOrderSchema.optional(),
}).refine(({ sortBy, sortOrder }) => sortBy !== undefined || sortOrder === undefined, {
  path: ["sortOrder"],
  message: "Provide sortBy when using sortOrder",
});

export const accountIdSchema = z.object({ id: z.uuid() });

export const updateAccountSchema = z.strictObject({
  name: accountName.optional(),
  balance: accountBalance.optional(),
}).refine(({ name, balance }) => name !== undefined || balance !== undefined, {
  message: "Provide a name or balance",
});

export type UpdateAccountInput = z.infer<typeof updateAccountSchema>;
