import { HttpException } from "../exceptions/http.execption.js";
import type { IUserRepository } from "../repositories/user.repository.js";
import type { CreateUserSettingsInput, OnboardingInput, UpdateProfileInput } from "../requests/user.request.js";
import type { OnboardingResponse, UpdateProfileResponse, UserMeResponse } from "../responses/user.response.js";
import type { UserSettings } from "../types/user.types.js";

export interface IUserService {
  getProfile(userId: string): Promise<UserMeResponse>;
  updateProfile(userId: string, input: UpdateProfileInput): Promise<UpdateProfileResponse>;
  getSettings(userId: string): Promise<UserSettings>;
  createSettings(userId: string, input: CreateUserSettingsInput): Promise<UserSettings>;
  onboarding: (userId: string, input: OnboardingInput) => Promise<{ created: boolean; profile: OnboardingResponse }>;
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

  public async updateProfile(userId: string, input: UpdateProfileInput): Promise<UpdateProfileResponse> {
    const profile = await this.userRepo.updateProfile(userId, input);
    if (!profile) throw new HttpException(404, "User not found");
    return profile;
  }

  public async getSettings(userId: string): Promise<UserSettings> {
    const settings = await this.userRepo.findSetting(userId);
    if (!settings) throw new HttpException(404, "User settings not found");
    return settings;
  }

  public async createSettings(userId: string, { baseCurrency }: CreateUserSettingsInput): Promise<UserSettings> {
    return this.userRepo.createSettings(userId, baseCurrency);
  }

  public async onboarding(userId: string, input: OnboardingInput): Promise<{ created: boolean; profile: OnboardingResponse }> {
    const result = await this.userRepo.completeOnboarding(
      userId,
      input.firstName,
      input.lastname,
      input.currencyCode,
    );
    if (result === "not_found") throw new HttpException(404, "User not found");
    if (result === "currency_required") throw new HttpException(400, "Please choose a currency");

    const { settings, ...user } = await this.getProfile(userId);
    return {
      created: result === "completed",
      profile: { user, userSettings: settings },
    };
  }
}
