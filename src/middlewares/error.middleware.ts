import type { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";
import { env } from "../config/env.js";
import { getDatabaseErrorResponse } from "../db/errors.js";
import { HttpException } from "../exceptions/http.execption.js";
import type { ApiResponse, ValidationError } from "../responses/base.response.js";
import { getHttpErrorCode } from "../utils/http.utils.js";

const isProduction = env.APP_ENV === "prod" || env.APP_ENV === "production";

export function errorMiddleware(
  err: unknown,
  _: Request,
  res: Response,
  next: NextFunction,
): void {
  if (res.headersSent) {
    return next(err);
  }

  const databaseError = getDatabaseErrorResponse(err);
  let status = 500;
  let message = "Internal Server Error";
  let details: ValidationError[] = [];

  if (databaseError) {
    status = databaseError.status;
  } else if (err instanceof HttpException) {
    status = err.status;
    message = err.message;
  } else if (err instanceof ZodError) {
    status = 400;
    message = err.issues[0]?.message ?? "validation failed";

    const messagesByField = new Map<string, string[]>();
    for (const issue of err.issues) {
      const field = issue.path.map(String).join(".");
      const messages = messagesByField.get(field) ?? [];
      messages.push(issue.message);
      messagesByField.set(field, messages);
    }
    details = Array.from(messagesByField, ([field, messages]) => ({ field, messages }));
  } else if (err instanceof Error) {
    const type = "type" in err ? err.type : undefined;

    if (type === "entity.parse.failed") {
      status = 400;
      message = "Invalid JSON body";
    } else if (type === "entity.too.large") {
      status = 413;
      message = "Request body too large";
    } else if (!isProduction) {
      message = err.message;
    }
  }

  const response: ApiResponse<null> = {
    success: false,
    data: null,
    errorInfo: databaseError?.errorInfo ?? {
      code: getHttpErrorCode(status),
      message,
      details,
    },
    timestamp: new Date().toISOString(),
  };

  if (!databaseError && !isProduction && err instanceof Error && err.stack !== undefined) {
    response.stack = err.stack;
  }

  res.status(status).json(response);
}
