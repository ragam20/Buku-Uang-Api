import { STATUS_CODES } from "node:http";

export function getHttpErrorCode(status: number): string {
  return (
    STATUS_CODES[status]
      ?.toUpperCase()
      .replaceAll("'", "")
      .replace(/[^A-Z0-9]+/g, "_") ?? "UNKNOWN_ERROR"
  );
}
