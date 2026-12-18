import * as z from "zod";
import { transactionTypeWithoutBalanceAdjustment } from "./transaction.request.js";

const calendarDate = z.iso.date()
  .refine((date) => !date.startsWith("0000-"), "Year must be at least 0001");

export const incomeExpenseSchema = z.object({
  start: calendarDate,
  end: calendarDate,
}).refine(({ start, end }) => start < end, {
  path: ["end"],
  message: "End date must be after start date",
});

export const categoryBreakdownQuery = z.object({
  type: transactionTypeWithoutBalanceAdjustment,
  start: calendarDate,
  end: calendarDate
})
