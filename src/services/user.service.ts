import { HttpException } from "../exceptions/http.execption.js";
import type { IUserRepository } from "../repositories/user.repository.js";
import type { CreateUserSettingsInput, OnboardingInput } from "../requests/user.request.js";
import type { OnboardingResponse, UserMeResponse } from "../responses/user.response.js";
import type { UserSettings } from "../types/user.types.js";

export interface IUserService {
  getProfile(userId: string): Promise<UserMeResponse>;
  getSettings(userId: string): Promise<UserSettings>;
  createSettings(userId: string, input: CreateUserSettingsInput): Promise<UserSettings>;
  onboarding: (userId: string, input: OnboardingInput) => Promise<OnboardingResponse>;
}

export class UserService implements IUserService {
  constructor(private readonly userRepo: IUserRepository) { }

  public async getProfile(userId: string): Promise<UserMeResponse> {
    const profile = await this.userRepo.findUserAndSettings(userId);
    if (!profile) throw new HttpException(404, "User not found");

    return {
      id: profile.id,
      firstName: profile.firstName,
      lastName: profile.lastName,
      username: profile.username,
      email: profile.email,
      imgUrl: profile.imgUrl,
      emailVerifiedAt: profile.emailVerifiedAt?.toISOString() ?? null,
      onboardingAt: profile.onboardingCompletedAt?.toISOString() ?? null,
      createdAt: profile.createdAt.toISOString(),
      updatedAt: profile.updatedAt.toISOString(),
      settings: profile.settings.map((setting) => ({
        ...setting,
        createdAt: setting.createdAt.toISOString(),
        updatedAt: setting.updatedAt.toISOString(),
      })),
    };
  }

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
      input.lastname ?? null,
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
