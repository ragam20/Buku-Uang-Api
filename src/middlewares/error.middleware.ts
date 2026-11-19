import type { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";
import { env } from "../config/env.js";
import { HttpException } from "../exceptions/http.execption.js";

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

  let status = 500;
  let message = "Internal Server Error";

  if (err instanceof HttpException) {
    status = err.status;
    message = err.message;
  } else if (err instanceof ZodError) {
    status = 400;
    message = err.issues[0]?.message ?? "validation failed";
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

  res.status(status).json({
    success: false,
    error: {
      code: status,
      message,
      ...(!isProduction && err instanceof Error && { stack: err.stack }),
    },
  });
}
