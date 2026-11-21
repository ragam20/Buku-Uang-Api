import type { Database } from "../db/index.js";
import type { NewUser, User } from "../types/user.types.js";
import * as schema from "../db/schema/index.js"

export interface IAuthRepository {
  register: (user: NewUser) => Promise<User>;
}

export class AuthRepository implements IAuthRepository {
  constructor(private readonly db: Database) { }

  public async register(newUser: Omit<NewUser, "email" | "createdAt" | "updatedAt">): Promise<User> {
    const [createdUser] = await this.db.insert(schema.user).values(newUser).returning();

    if (!createdUser) {
      throw new Error("User insert returned no row");
    }

    return createdUser;
  }
}
