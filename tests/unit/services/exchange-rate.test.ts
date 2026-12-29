import assert from "node:assert/strict";
import { test } from "node:test";
import { ZodError } from "zod";
import { ExchangeRateService } from "../../../src/services/exchange-rate.service.js";
import { now, stub } from "../helpers.js";

test("current rates use the USD pair for both direct and inverse quotes", async () => {
  const service = new ExchangeRateService(stub({
    findByPair: async (base, quote) => {
      assert.deepEqual([base, quote], ["USD", "IDR"]);
      return { rate: "16000", inverseRate: "0.0000625", rateDate: "2024-02-28", provider: "frankfurter", updatedAt: now };
    },
  }));
  const metadata = { rateDate: "2024-02-28", provider: "frankfurter", updatedAt: now.toISOString() };
  assert.deepEqual(await service.getCurrentRate({ base: "USD", quote: "IDR" }), {
    base: "USD", quote: "IDR", rate: "16000", ...metadata,
  });
  assert.deepEqual(await service.getCurrentRate({ base: "IDR", quote: "USD" }), {
    base: "IDR", quote: "USD", rate: "0.0000625", ...metadata,
  });
});

test("missing current rates are unavailable, while historical lookups report no match", async () => {
  const service = new ExchangeRateService(stub({
    findByPair: async () => undefined, findResolvedHistoricalRate: async () => undefined,
  }));
  const pair = { base: "USD", quote: "IDR" } as const;
  await assert.rejects(service.getCurrentRate(pair), { status: 503 });
  assert.deepEqual(await service.resolveHistoricalRate({ ...pair, date: "2024-01-01" }), { found: false });
});

test("historical lookups normalize currencies, short-circuit matching pairs and preserve rate provenance", async () => {
  const selected = { rate: "17200", method: "usd_cross", rateDate: "2024-02-23" } as const;
  const service = new ExchangeRateService(stub({
    findResolvedHistoricalRate: async (...args) => {
      assert.deepEqual(args, ["EUR", "IDR", "2024-02-25"]);
      return selected;
    },
  }));
  const input = { base: " eur ", quote: "idr", date: "2024-02-25" };
  assert.deepEqual(await service.resolveHistoricalRate(input), { found: true, ...selected });
  assert.deepEqual(await service.resolveHistoricalRate({ ...input, base: "IDR" }), {
    found: true, rate: "1", method: "same_currency", rateDate: null,
  });
  await assert.rejects(service.resolveHistoricalRate({ ...input, date: "2024-02-30" }), ZodError);
});

test("sync keeps the latest quote and preserves the exact decimal text of every historical observation", async t => {
  const body = `[
    {"base":"USD","quote":"IDR","rate":16000.125,"date":"2024-02-29"},
    {"base":"USD","quote":"IDR","rate":15000.123456789012345,"date":"2024-02-27"},
    {"base":"USD","quote":"USD","rate":1,"date":"2024-02-29"},
    {"base":"USD","quote":"EUR","rate":0.90,"date":"2024-02-28"}
  ]`;
  t.mock.method(globalThis, "fetch", async () => new Response(body));
  const writes: unknown[] = [];
  const service = new ExchangeRateService(stub({
    upsertMany: async (rates, history) => {
      writes.push(rates, history.map(({ quote, rate, rateDate, source }) => [quote, rate, rateDate, source]));
    },
  }));

  assert.deepEqual(await service.syncRate(), { syncCount: 3 });
  assert.deepEqual(writes, [
    [
      { base: "USD", quote: "IDR", rate: "16000.125", rateDate: "2024-02-29", provider: "frankfurter" },
      { base: "USD", quote: "EUR", rate: "0.9", rateDate: "2024-02-28", provider: "frankfurter" },
    ],
    [
      ["IDR", "16000.125", "2024-02-29", "frankfurter"],
      ["IDR", "15000.123456789012345", "2024-02-27", "frankfurter"],
      ["EUR", "0.90", "2024-02-28", "frankfurter"],
    ],
  ]);
});

test("sync rejects provider failures and malformed or empty payloads before storage", async t => {
  const service = new ExchangeRateService(stub());
  const responses = [
    new Response("", { status: 503 }),
    new Response("bad json"),
    Response.json([]),
    Response.json([{ date: "2024-02-29", base: "USD", quote: "IDR", rate: -1 }]),
  ];
  t.mock.method(globalThis, "fetch", async () => responses.shift());
  await assert.rejects(service.syncRate(), /frankfurter API error: 503/);
  await assert.rejects(service.syncRate(), SyntaxError);
  await assert.rejects(service.syncRate(), ZodError);
  await assert.rejects(service.syncRate(), ZodError);
});
