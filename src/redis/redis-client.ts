import { createClient, type RedisClientType } from "redis";
import { env } from "../config/env.js";

export class RedisClient {
  private readonly client: RedisClientType;
  private stopping = false;

  constructor() {
    this.client = createClient({ url: env.REDIS_URL });
    this.client.on("connect", () => {
      if (this.stopping) this.client.destroy();
    });
    this.client.on("error", (error) => {
      console.error("Redis client error", error);
    });
  }

  public connect(): void {
    if (this.client.isOpen) return;

    this.stopping = false;
    void this.client.connect().catch(() => undefined);
  }

  public async disconnect(): Promise<void> {
    this.stopping = true;
    if (!this.client.isOpen) return;

    if (this.client.isReady) {
      await this.client.close();
      return;
    }

    this.client.destroy();
  }

  public async set<T>(key: string, value: T, ttlSeconds?: number): Promise<void> {
    this.validateKey(key);
    if (ttlSeconds !== undefined) this.validateTtl(ttlSeconds);
    this.ensureReady();

    const serialized = this.serialize(value);
    if (ttlSeconds === undefined) {
      await this.client.set(key, serialized);
      return;
    }

    await this.client.set(key, serialized, {
      expiration: { type: "EX", value: ttlSeconds },
    });
  }

  public async setIfAbsent<T>(key: string, value: T, expiresAtMs: number): Promise<boolean> {
    this.validateKey(key);
    this.ensureReady();

    const result = await this.client.set(key, this.serialize(value), {
      condition: "NX",
      expiration: { type: "PXAT", value: expiresAtMs },
    });
    return result === "OK";
  }

  public async executeScript(script: string, key: string, args: string[]): Promise<unknown> {
    this.validateKey(key);
    this.ensureReady();

    return this.client.eval(script, { keys: [key], arguments: args });
  }

  public async get<T = unknown>(key: string): Promise<T | null> {
    this.validateKey(key);
    this.ensureReady();

    const value = await this.client.get(key);
    return value === null ? null : JSON.parse(value) as T;
  }

  public async delete(key: string): Promise<boolean> {
    this.validateKey(key);
    this.ensureReady();

    return await this.client.del(key) > 0;
  }

  public async exists(key: string): Promise<boolean> {
    this.validateKey(key);
    this.ensureReady();

    return await this.client.exists(key) > 0;
  }

  public async expire(key: string, ttlSeconds: number): Promise<boolean> {
    this.validateKey(key);
    this.validateTtl(ttlSeconds);
    this.ensureReady();

    return await this.client.expire(key, ttlSeconds) > 0;
  }

  public async ttl(key: string): Promise<number> {
    this.validateKey(key);
    this.ensureReady();

    return this.client.ttl(key);
  }

  private serialize(value: unknown): string {
    let serialized: string | undefined;
    try {
      serialized = JSON.stringify(value);
    } catch (error) {
      throw new TypeError("Redis value must be JSON-serializable", { cause: error });
    }

    if (serialized === undefined) {
      throw new TypeError("Redis value must be JSON-serializable");
    }

    return serialized;
  }

  private ensureReady(): void {
    if (!this.client.isReady) {
      throw new Error("Redis client is not ready");
    }
  }

  private validateKey(key: string): void {
    if (key.trim().length === 0) {
      throw new TypeError("Redis key can't be empty");
    }
  }

  private validateTtl(ttlSeconds: number): void {
    if (!Number.isInteger(ttlSeconds) || ttlSeconds <= 0) {
      throw new TypeError("TTL must be a positive integer");
    }
  }
}

export const redisClient = new RedisClient();
