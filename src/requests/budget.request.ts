import * as z from "zod";
import { budgetPeriodTypeEnum, budgetScopeEnum } from "../db/schema/budgets.js";
import { budgetFinancialStatuses, budgetStatuses } from "../types/budget.types.js";

const calendarDate = z.iso.date()
  .refine((date) => !date.startsWith("0000-"), "Year must be at least 0001");

const amount = z.string().trim()
  .regex(/^(?:\d{1,16}(?:\.\d{1,4})?|\.\d{1,4})$/, "Enter a decimal amount with up to 4 fractional digits")
  .regex(/[1-9]/, "Amount must be greater than zero")
  .refine((value) => {
    const [whole = "", fraction = ""] = value.split(".");
    const digits = whole.replace(/^0+/, "");
    return digits.length < 10 || (digits === "1000000000" && !/[1-9]/.test(fraction));
  }, "Amount must be at most 1000000000");

const commonFields = {
  name: z.string().trim().min(1)
    .refine((name) => !name.includes("\0"), "Name must not contain null characters"),
  description: z.string()
    .refine((description) => !description.includes("\0"), "Description must not contain null characters")
    .nullish(),
  scope: z.enum(budgetScopeEnum.enumValues),
  categoryIds: z.array(z.uuid().transform((id) => id.toLowerCase())).default([]),
  amount,
  currency: z.string().trim().regex(/^[A-Za-z]{3}$/, "Enter a three-letter currency code").toUpperCase(),
  startDate: calendarDate,
};

export const createBudgetSchema = z.discriminatedUnion("periodType", [
  z.strictObject({
    ...commonFields,
    periodType: z.enum(budgetPeriodTypeEnum.enumValues).exclude(["custom"]),
  }),
  z.strictObject({
    ...commonFields,
    periodType: z.literal("custom"),
    endDate: calendarDate,
  }).refine(({ startDate, endDate }) => startDate <= endDate, {
    path: ["endDate"],
    message: "End date must be on or after start date",
  }),
]).superRefine(({ scope, categoryIds }, context) => {
  if (scope === "category" && categoryIds.length === 0) {
    context.addIssue({ code: "custom", path: ["categoryIds"], message: "Choose at least one expense category" });
  }
  if (scope === "overall" && categoryIds.length > 0) {
    context.addIssue({ code: "custom", path: ["categoryIds"], message: "Overall budgets cannot have categories" });
  }
  if (new Set(categoryIds).size !== categoryIds.length) {
    context.addIssue({ code: "custom", path: ["categoryIds"], message: "Choose each category only once" });
  }
});

export type CreateBudgetInput = z.infer<typeof createBudgetSchema>;

const timeZone = z.string().refine((value) => {
  if (/^[+-]/.test(value)) return false;
  try {
    new Intl.DateTimeFormat("en", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}, "Enter a valid IANA timezone");

export const budgetIdSchema = z.object({ id: z.uuid() });

export const budgetDetailQuerySchema = z.object({
  timezone: timeZone.default("Asia/Jakarta"),
});

export const listBudgetSchema = budgetDetailQuerySchema.extend({
  search: z.string().trim()
    .refine((search) => !search.includes("\0"), "Search must not contain null characters").optional(),
  status: z.enum(budgetStatuses).optional(),
  financialStatus: z.enum(budgetFinancialStatuses).optional(),
  scope: commonFields.scope.optional(),
  currency: commonFields.currency.optional(),
  startDate: calendarDate.optional(),
  endDate: calendarDate.optional(),
  categoryId: z.uuid().optional(),
}).refine(({ startDate, endDate }) => startDate === undefined || endDate === undefined || startDate <= endDate, {
  path: ["endDate"],
  message: "End date must be on or after start date",
});

export type ListBudgetInput = z.infer<typeof listBudgetSchema>;
