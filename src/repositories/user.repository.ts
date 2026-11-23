import { and, eq, isNull } from "drizzle-orm";
import type { Database } from "../db/index.js";
import { userSettings } from "../db/schema/user_settings.js";
import type { UserSettings } from "../types/user.types.js";

const settingsFields = { baseCurrency: userSettings.baseCurrency };

export interface IUserRepository {
  findSettings(userId: string): Promise<UserSettings | undefined>;
  createSettings(userId: string, baseCurrency: string): Promise<UserSettings>;
}

export class UserRepository implements IUserRepository {
  constructor(private readonly db: Database) { }

  public async findSettings(userId: string): Promise<UserSettings | undefined> {
    const [settings] = await this.db.select(settingsFields).from(userSettings)
      .where(and(eq(userSettings.userId, userId), isNull(userSettings.deletedAt)));
    return settings;
  }

  public async createSettings(userId: string, baseCurrency: string): Promise<UserSettings> {
    const [settings] = await this.db.insert(userSettings).values({ userId, baseCurrency })
      .returning(settingsFields);
    if (!settings) throw new Error("User settings insert returned no row");
    return settings;
  }
}
