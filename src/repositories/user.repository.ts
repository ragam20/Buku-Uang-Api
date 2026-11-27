import { and, eq, isNull } from "drizzle-orm";
import type { Database } from "../db/index.js";
import { userSettings } from "../db/schema/user_settings.js";
import type { UserSettings, UserWithSettings } from "../types/user.types.js";
import { user } from "../db/schema/users.js";

const settingsFields = {
  id: userSettings.id,
  baseCurrency: userSettings.baseCurrency,
  createdAt: userSettings.createdAt,
  updatedAt: userSettings.updatedAt,
};

export interface IUserRepository {
  findSetting(userId: string): Promise<UserSettings | undefined>;
  findUserAndSettings(userId: string): Promise<UserWithSettings | undefined>;
  completeOnboarding(userId: string, firstName: string, lastName: string | null, baseCurrency: string): Promise<boolean>;
  createSettings(userId: string, baseCurrency: string): Promise<UserSettings>;
}

export class UserRepository implements IUserRepository {
  constructor(private readonly db: Database) { }

  public async findUserAndSettings(userId: string): Promise<UserWithSettings | undefined> {
    const rows = await this.db
      .select({
        id: user.id,
        username: user.username,
        firstName: user.firstName,
        lastName: user.lastName,
        email: user.email,
        imgUrl: user.imgUrl,
        emailVerifiedAt: user.emailVerifiedAt,
        onboardingCompletedAt: user.onboardingCompletedAt,
        createdAt: user.createdAt,
        updatedAt: user.updatedAt,
        settings: {
          id: userSettings.id,
          baseCurrency: userSettings.baseCurrency,
          createdAt: userSettings.createdAt,
          updatedAt: userSettings.updatedAt,
        },
      })
      .from(user)
      .leftJoin(
        userSettings,
        and(
          eq(user.id, userSettings.userId),
          isNull(userSettings.deletedAt),
        ),
      )
      .where(eq(user.id, userId));

    const first = rows[0];
    if (!first) return undefined;

    return {
      id: first.id,
      username: first.username,
      firstName: first.firstName,
      lastName: first.lastName,
      email: first.email,
      imgUrl: first.imgUrl,
      emailVerifiedAt: first.emailVerifiedAt,
      onboardingCompletedAt: first.onboardingCompletedAt,
      createdAt: first.createdAt,
      updatedAt: first.updatedAt,
      settings: rows.flatMap(({ settings }) =>
        settings === null ? [] : [settings],
      ),
    };
  }

  public async completeOnboarding(
    userId: string,
    firstName: string,
    lastName: string | null,
    baseCurrency: string,
  ): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      const [updatedUser] = await tx.update(user)
        .set({ firstName, lastName, onboardingCompletedAt: new Date() })
        .where(eq(user.id, userId))
        .returning({ id: user.id });

      if (!updatedUser) return false;

      await tx.insert(userSettings).values({ userId, baseCurrency });
      return true;
    });
  }

  public async findSetting(userId: string): Promise<UserSettings | undefined> {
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
