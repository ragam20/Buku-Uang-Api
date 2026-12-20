import { and, eq, isNull, gt } from "drizzle-orm";
import type { Database } from "../db/index.js";
import * as schema from "../db/schema/user_sessions.js";
import type { NewTokenSession, TokenSession } from "../types/user-session.types.js"

export interface ISessionRepository {
  create: (newToken: NewTokenSession) => Promise<TokenSession>;
  rotate: (oldTokenHash: string, newTokenHash: string, expiresAt: Date) => Promise<TokenSession | undefined>;
  revoke: (tokenHash: string) => Promise<boolean>;
  findByTokenHash: (tokenHash: string) => Promise<TokenSession | undefined>;
}

export class SessionRepository implements ISessionRepository {

  constructor(private readonly db: Database) { }

  public async findByTokenHash(tokenHash: string): Promise<TokenSession | undefined> {
    const [tokenSession] = await this.db.select().from(schema.userSesssion).where(eq(schema.userSesssion.tokenHash, tokenHash)).limit(1);
    return tokenSession;
  }

  public async create(newToken: Omit<NewTokenSession, "id" | "created_at">): Promise<TokenSession> {
    const [session] = await this.db.insert(schema.userSesssion).values(newToken).returning();
    if (!session) throw new Error("Session insert returned no row");
    return session;
  }

  public async rotate(oldTokenHash: string, newTokenHash: string, expiresAt: Date): Promise<TokenSession | undefined> {
    const [session] = await this.db
      .update(schema.userSesssion)
      .set({
        tokenHash: newTokenHash,
        lastUsedAt: new Date(),
        expiresAt: expiresAt,
      }).where(
        and(
          eq(schema.userSesssion.tokenHash, oldTokenHash),
          gt(schema.userSesssion.expiresAt, new Date()),
          isNull(schema.userSesssion.revokedAt),
        )
      ).returning();

    return session;
  }

  public async revoke(tokenHash: string): Promise<boolean> {
    await this.db.update(schema.userSesssion).set({ revokedAt: new Date() }).where(eq(schema.userSesssion.tokenHash, tokenHash));
    return true
  }
}
