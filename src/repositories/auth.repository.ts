import { randomUUID } from "node:crypto";
import { and, eq, isNotNull, sql } from "drizzle-orm";
import { getDatabaseErrorResponse } from "../db/errors.js";
import type { Database } from "../db/index.js";
import { authProvider } from "../db/schema/auth_providers.js";
import { defaultCategoryFolders } from "../db/seed.js";
import type { NewUser, User } from "../types/user.types.js";
import * as schema from "../db/schema/index.js"

export interface IAuthRepository {
  register: (user: NewUser) => Promise<User>;
  findByUsername: (username: string) => Promise<User | undefined>;
  findByVerifiedEmail: (email: string) => Promise<User | undefined>;
  findUserByUserId: (id: string) => Promise<User | undefined>;
  findOrCreateGoogleUser: (googleId: string, email: string, newUser: NewUser) => Promise<User | undefined>;
}

export class AuthRepository implements IAuthRepository {
  constructor(private readonly db: Database) { }

  public async findOrCreateGoogleUser(googleId: string, email: string, newUser: NewUser): Promise<User | undefined> {
    const linkedUser = await this.findByGoogleId(googleId);
    if (linkedUser) return linkedUser;

    try {
      const createdUser = await this.db.transaction(async (tx) => {
        const [existingEmail] = await tx.select({ id: schema.user.id }).from(schema.user)
          .where(sql`lower(${schema.user.email}) = lower(${email})`)
          .limit(1);
        if (existingEmail) return undefined;

        const [created] = await tx.insert(schema.user).values(newUser).returning();
        if (!created) throw new Error("User insert returned no row");

        await tx.insert(authProvider).values({
          provider: "google",
          providerUserId: googleId,
          userId: created.id,
        });
        await tx.insert(schema.category).values(defaultCategoryRows(created.id));
        return created;
      });

      // A concurrent sign-in may have committed before the email check.
      return createdUser ?? await this.findByGoogleId(googleId);
    } catch (error) {
      const code = getDatabaseErrorResponse(error)?.errorInfo.code;
      if (code !== "EMAIL_ALREADY_IN_USE" && code !== "AUTH_PROVIDER_IDENTITY_ALREADY_LINKED") {
        throw error;
      }

      // Read again after rollback so we can reuse a concurrent sign-in's user.
      const linkedUser = await this.findByGoogleId(googleId);
      if (linkedUser || code === "EMAIL_ALREADY_IN_USE") return linkedUser;
      throw error;
    }
  }

  private async findByGoogleId(googleId: string): Promise<User | undefined> {
    const [result] = await this.db.select({ user: schema.user }).from(authProvider)
      .innerJoin(schema.user, eq(authProvider.userId, schema.user.id))
      .where(and(eq(authProvider.provider, "google"), eq(authProvider.providerUserId, googleId)))
      .limit(1);
    return result?.user;
  }

  public async findUserByUserId(id: string): Promise<User | undefined> {
    const [result] = await this.db.select().from(schema.user).where(eq(schema.user.id, id)).limit(1);
    return result;
  }

  public async register(newUser: Omit<NewUser, "email" | "createdAt" | "updatedAt">): Promise<User> {
    return this.db.transaction(async (tx) => {
      const [createdUser] = await tx.insert(schema.user).values(newUser).returning();

      if (!createdUser) {
        throw new Error("User insert returned no row");
      }

      await tx.insert(schema.category).values(defaultCategoryRows(createdUser.id));
      return createdUser;
    });
  }

  public async findByUsername(username: string): Promise<User | undefined> {
    const [user] = await this.db.select().from(schema.user)
      .where(sql`lower(${schema.user.username}) = lower(${username})`)
      .limit(1);

    return user;
  }

  public async findByVerifiedEmail(email: string): Promise<User | undefined> {
    const [user] = await this.db.select().from(schema.user)
      .where(and(
        sql`lower(${schema.user.email}) = lower(${email})`,
        isNotNull(schema.user.emailVerifiedAt),
      ))
      .limit(1);

    return user;
  }
}

function defaultCategoryRows(userId: string): (typeof schema.category.$inferInsert)[] {
  return defaultCategoryFolders.flatMap(({ name, type, children }) => {
    const folderId = randomUUID();
    return [
      { id: folderId, name, userId, parentId: null, categoryType: null },
      ...children.map((name) => ({ name, userId, parentId: folderId, categoryType: type })),
    ];
  });
}
