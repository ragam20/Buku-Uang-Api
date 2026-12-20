import { STATUS_CODES } from "node:http";
import * as z from "zod";

export const sortOrderSchema = z.enum(["asc", "desc"]);
export type SortOrder = z.infer<typeof sortOrderSchema>;

const positiveIntegerQuery = z.string().regex(/^[1-9]\d*$/).transform(Number).pipe(z.int().positive());

export function parsePagination(query: unknown, defaultLimit: number) {
  return z.object({
    page: positiveIntegerQuery.default(1),
    limit: positiveIntegerQuery.pipe(z.int().max(100)).prefault(String(defaultLimit)),
  }).transform(({ page, limit }) => ({
    page,
    limit,
    offset: (page - 1) * limit,
  })).refine(({ offset }) => Number.isSafeInteger(offset), {
    path: ["page"],
    message: "Page is too large for the selected limit",
  }).parse(query);
}

export function getPaginationMeta({ page, limit }: { page: number; limit: number }, total: number) {
  const totalPages = Math.ceil(total / limit);
  return { page, limit, total, totalPages: totalPages, hasNextPage: page < totalPages, hasPreviousPage: page > 1 };
}

export function getHttpErrorCode(status: number): string {
  return (
    STATUS_CODES[status]
      ?.toUpperCase()
      .replaceAll("'", "")
      .replace(/[^A-Z0-9]+/g, "_") ?? "UNKNOWN_ERROR"
  );
}
