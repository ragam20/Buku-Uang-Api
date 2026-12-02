import { Redis } from "ioredis";
import { env } from "../config/env.js";

export function createQueueConnection() {
  return new Redis(env.REDIS_URL, { maxRetriesPerRequest: 1 });
}

export function createWorkerConnection() {
  return new Redis(env.REDIS_URL, { maxRetriesPerRequest: null });
}
