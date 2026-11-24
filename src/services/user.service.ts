import { HttpException } from "../exceptions/http.execption.js";
import type { IUserRepository } from "../repositories/user.repository.js";
import type { CreateUserSettingsInput, OnboardingInput } from "../requests/user.request.js";
import type { OnboardingResponse } from "../responses/user.response.js";
import type { UserSettings } from "../types/user.types.js";

export interface IUserService {
  getSettings(userId: string): Promise<UserSettings>;
  createSettings(userId: string, input: CreateUserSettingsInput): Promise<UserSettings>;
  onboarding: (userId: string, input: OnboardingInput) => Promise<OnboardingResponse>;
}

export class UserService implements IUserService {
  constructor(private readonly userRepo: IUserRepository) { }

  public async getSettings(userId: string): Promise<UserSettings> {
    const settings = await this.userRepo.findSetting(userId);
    if (!settings) throw new HttpException(404, "User settings not found");
    return settings;
  }

  public async createSettings(userId: string, { baseCurrency }: CreateUserSettingsInput): Promise<UserSettings> {
    return this.userRepo.createSettings(userId, baseCurrency);
  }

  public async onboarding(userId: string, input: OnboardingInput): Promise<OnboardingResponse> {
    const completed = await this.userRepo.completeOnboarding(
      userId,
      input.firstName,
      input.lastname,
      input.currencyCode,
    );
    if (!completed) throw new HttpException(404, "User not found");

    const userWithSettings = await this.userRepo.findUserAndSettings(userId);
    if (!userWithSettings) throw new HttpException(404, "User not found");

    return {
      user: {
        id: userWithSettings.id,
        firstName: userWithSettings.firstName,
        lastName: userWithSettings.lastName,
        username: userWithSettings.username,
        email: userWithSettings.email,
        imgUrl: userWithSettings.imgUrl,
        emailVerifiedAt: userWithSettings.emailVerifiedAt?.toISOString() ?? null,
        onboardingAt: userWithSettings.onboardingCompletedAt?.toISOString() ?? null,
        createdAt: userWithSettings.createdAt.toISOString(),
        updatedAt: userWithSettings.updatedAt.toISOString(),
      },
      userSettings: userWithSettings.settings.map((setting) => ({
        ...setting,
        createdAt: setting.createdAt.toISOString(),
        updatedAt: setting.updatedAt.toISOString(),
      })),
    };
  }
}
