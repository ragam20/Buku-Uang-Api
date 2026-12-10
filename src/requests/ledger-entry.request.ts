import * as z from "zod";
import { transactionTypeEnum } from "../db/schema/transaction_types.js";
import { sortOrderSchema } from "../utils/http.utils.js";

const ledgerDate = z.iso.date().refine(
  (date) => !date.startsWith("0000-"),
  "Year must be at least 0001",
);

export const listLedgerEntriesQuerySchema = z.object({
  fromDate: ledgerDate.optional(),
  toDate: ledgerDate.optional(),
  type: z.enum(transactionTypeEnum.enumValues).optional(),
  search: z.string().trim().refine(
    (search) => !search.includes("\0"),
    "Search must not contain null characters",
  ).optional(),
  sortBy: sortOrderSchema.default("desc"),
}).refine(({ fromDate, toDate }) => !fromDate || !toDate || fromDate <= toDate, {
  path: ["toDate"],
  message: "To date must be on or after From date",
});

export type ListLedgerEntriesInput = z.infer<typeof listLedgerEntriesQuerySchema>;
