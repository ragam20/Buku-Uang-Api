import assert from "node:assert/strict";
import { test } from "node:test";
import type { Request, Response } from "express";
import { z } from "zod";
import { HttpException } from "../src/exceptions/http.execption.js";
import type { ApiResponse } from "../src/responses/base.response.js";

Object.assign(process.env, {
  APP_ENV: "production",
  DATABASE_URL: "postgres://localhost/test",
  JWT_SECRET: "test",
  JWT_EXP: "1h",
  JWT_AUD: "test",
  JWT_ISS: "test",
});

const { errorMiddleware } = await import("../src/middlewares/error.middleware.js");
const validation = z.object({ name: z.string() }).safeParse({});
const malformedJson = Object.assign(new SyntaxError(), { type: "entity.parse.failed" });
const oversizedBody = Object.assign(new Error(), { type: "entity.too.large" });

const cases = [
  ["missing resource", new HttpException(404, "Resource missing"), 404, "NOT_FOUND"],
  ["unexpected error", new Error("Private error"), 500, "INTERNAL_SERVER_ERROR"],
  ["validation failure", validation.error, 400, "BAD_REQUEST"],
  ["malformed JSON", malformedJson, 400, "BAD_REQUEST"],
  ["oversized body", oversizedBody, 413, "PAYLOAD_TOO_LARGE"],
  ["status phrase with punctuation", new HttpException(418, "Teapot"), 418, "IM_A_TEAPOT"],
  ["unrecognized status", new HttpException(499, "Client closed request"), 499, "UNKNOWN_ERROR"],
] as const;

for (const [name, error, expectedStatus, expectedCode] of cases) {
  test(`returns the HTTP status and symbolic code for ${name}`, () => {
    let status: number | undefined;
    let body: ApiResponse<null> | undefined;
    const response = {
      headersSent: false,
      status(value: number) {
        status = value;
        return this;
      },
      json(value: ApiResponse<null>) {
        body = value;
      },
    };

    errorMiddleware(error, {} as Request, response as unknown as Response, () => {
      assert.fail("Expected the middleware to send a response");
    });

    assert.equal(status, expectedStatus);
    assert.equal(body?.errorInfo?.code, expectedCode);
  });
}
