import { and, eq, isNotNull, sql } from "drizzle-orm";
import type { Database } from "../db/index.js";
import type { NewUser, User } from "../types/user.types.js";
import * as schema from "../db/schema/index.js"

export interface IAuthRepository {
  register: (user: NewUser) => Promise<User>;
  findByUsername: (username: string) => Promise<User | undefined>;
  findByVerifiedEmail: (email: string) => Promise<User | undefined>;
  findUserByUserId: (id: string) => Promise<User | undefined>;
}

export class AuthRepository implements IAuthRepository {
  constructor(private readonly db: Database) { }

  public async findUserByUserId(id: string): Promise<User | undefined> {
    const [result] = await this.db.select().from(schema.user).where(eq(schema.user.id, id)).limit(1);
    return result;
  }

  public async register(newUser: Omit<NewUser, "email" | "createdAt" | "updatedAt">): Promise<User> {
    const [createdUser] = await this.db.insert(schema.user).values(newUser).returning();

    if (!createdUser) {
      throw new Error("User insert returned no row");
    }

    return createdUser;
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
