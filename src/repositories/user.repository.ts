import { and, eq, isNull } from "drizzle-orm";
import type { Database } from "../db/index.js";
import { userSettings } from "../db/schema/user_settings.js";
import type { UserSettings, UserWithSettings } from "../types/user.types.js";
import { user } from "../db/schema/users.js";
import type { UpdateProfileInput } from "../requests/user.request.js";

type ProfileName = Pick<UserWithSettings, "firstName" | "lastName">;

const settingsFields = {
  id: userSettings.id,
  baseCurrency: userSettings.baseCurrency,
  createdAt: userSettings.createdAt,
  updatedAt: userSettings.updatedAt,
};

type OnboardingResult = "completed" | "already_completed" | "currency_required" | "not_found";

export interface IUserRepository {
  findSetting(userId: string, executor?: Pick<Database, "select">): Promise<UserSettings | undefined>;
  findUserAndSettings(userId: string): Promise<UserWithSettings | undefined>;
  updateProfile(userId: string, input: UpdateProfileInput): Promise<ProfileName | undefined>;
  completeOnboarding(userId: string, firstName: string, lastName: string | null, baseCurrency?: string): Promise<OnboardingResult>;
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

  public async updateProfile(userId: string, { firstName, lastName }: UpdateProfileInput): Promise<ProfileName | undefined> {
    const [profile] = await this.db.update(user)
      .set({ firstName, lastName })
      .where(eq(user.id, userId))
      .returning({ firstName: user.firstName, lastName: user.lastName });
    return profile;
  }

  public async completeOnboarding(
    userId: string,
    firstName: string,
    lastName: string | null,
    baseCurrency?: string,
  ): Promise<OnboardingResult> {
    return this.db.transaction(async (tx) => {
      const [profile] = await tx.select({ onboardingCompletedAt: user.onboardingCompletedAt })
        .from(user)
        .where(eq(user.id, userId))
        .for("no key update");

      if (!profile) return "not_found";
      if (profile.onboardingCompletedAt) return "already_completed";

      const [settings] = await tx.select({ id: userSettings.id }).from(userSettings)
        .where(and(eq(userSettings.userId, userId), isNull(userSettings.deletedAt)));
      if (!settings) {
        if (!baseCurrency) return "currency_required";

        await tx.insert(userSettings).values({ userId, baseCurrency })
          .onConflictDoNothing({ target: userSettings.userId, where: isNull(userSettings.deletedAt) });
      }

      await tx.update(user)
        .set({ firstName, lastName, onboardingCompletedAt: new Date() })
        .where(eq(user.id, userId));

      return "completed";
    });
  }

  public async findSetting(userId: string, executor: Pick<Database, "select"> = this.db): Promise<UserSettings | undefined> {
    const [settings] = await executor.select(settingsFields).from(userSettings)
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
