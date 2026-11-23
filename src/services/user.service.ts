import { HttpException } from "../exceptions/http.execption.js";
import type { IUserRepository } from "../repositories/user.repository.js";
import type { CreateUserSettingsInput } from "../requests/user.request.js";
import type { UserSettings } from "../types/user.types.js";

export interface IUserService {
  getSettings(userId: string): Promise<UserSettings>;
  createSettings(userId: string, input: CreateUserSettingsInput): Promise<UserSettings>;
  onboarding: (input: OnboardingInput) => Promise<void>;
}

export class UserService implements IUserService {
  constructor(private readonly userRepo: IUserRepository) { }

  public async getSettings(userId: string): Promise<UserSettings> {
    const settings = await this.userRepo.findSettings(userId);
    if (!settings) throw new HttpException(404, "User settings not found");
    return settings;
  }

  public async createSettings(userId: string, { baseCurrency }: CreateUserSettingsInput): Promise<UserSettings> {
    return this.userRepo.createSettings(userId, baseCurrency);
  }
}
