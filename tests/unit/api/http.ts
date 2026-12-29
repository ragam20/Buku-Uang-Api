import assert from "node:assert/strict";
import express, { type CookieOptions, type NextFunction, type Request, type Response } from "express";
import { stub } from "../helpers.js";

export function http(input: Partial<Request> = {}) {
  const req: Request = stub({ headers: {}, cookies: {}, get: express.request.get, ...input });
  const bodies: unknown[] = [];
  const cookies: { name: string; value: unknown; options?: CookieOptions }[] = [];
  const cleared: { name: string; options?: CookieOptions }[] = [];
  const forwarded: unknown[] = [];
  const next: NextFunction = (error?: unknown) => { forwarded.push(error); };
  const res: Response = stub({
    statusCode: 200, locals: {},
    status(code) { res.statusCode = code; return res; },
    json(body: unknown) { bodies.push(body); return res; },
    cookie(name: string, value: unknown, options: CookieOptions = {}) {
      cookies.push({ name, value, options });
      return res;
    },
    clearCookie(name, options = {}) { cleared.push({ name, options }); return res; },
  });
  return { req, res, next, bodies, cookies, cleared, forwarded };
}

export function successData(bodies: unknown[]) {
  assert.equal(bodies.length, 1);
  const [body] = bodies;
  assert.ok(body && typeof body === "object" && "success" in body && body.success === true && "data" in body);
  return body.data;
}
