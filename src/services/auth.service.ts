import { randomUUID } from "node:crypto";
import { compare, hash } from "bcryptjs";
import { HttpException } from "../exceptions/http.execption.js";
import type { IAuthRepository } from "../repositories/auth.repository.js";
import type { LoginInput, RegisterInput } from "../requests/index.js";
import type { AuthResponse, RegisterResponse } from "../responses/index.js";
import type { User } from "../types/user.types.js";
import { signToken } from "../utils/jtw.utils.js";

const dummyPasswordHash = "$2b$12$moOQ5Cny77VlH.72GqWwC.wQSx3mxFRGPDtRbuMvH8XIa3VBiNHnS";

export interface IAuthService {
  register: (input: RegisterInput) => Promise<RegisterResponse>;
  loginByUsername: (input: LoginInput) => Promise<AuthResponse>;
  loginByEmail: (input: LoginInput) => Promise<AuthResponse>;
}

export class AuthService implements IAuthService {
  constructor(private readonly authRepo: IAuthRepository) { }

  public async register(input: RegisterInput): Promise<RegisterResponse> {
    const passwordHash = await hash(input.password, 12);
    const id = randomUUID();
    const accessToken = await signToken({ uid: id, email: null });
    const user = await this.authRepo.register({
      id,
      firstName: input.firstName,
      username: input.username,
      passwordHash,
    });

    return toAuthResponse(user, accessToken);
  }

  public async loginByUsername(input: LoginInput): Promise<AuthResponse> {
    const user = await this.authRepo.findByUsername(input.identifier);
    return this.completeLogin(user, input.password);
  }

  public async loginByEmail(input: LoginInput): Promise<AuthResponse> {
    const user = await this.authRepo.findByVerifiedEmail(input.identifier);
    return this.completeLogin(user, input.password);
  }

  private async completeLogin(user: User | undefined, password: string): Promise<AuthResponse> {
    const passwordMatches = await compare(password, user?.passwordHash || dummyPasswordHash);

    if (!user?.passwordHash || !passwordMatches) {
      throw new HttpException(401, "Invalid credentials");
    }

    const accessToken = await signToken({ uid: user.id, email: user.email });
    return toAuthResponse(user, accessToken);
  }
}

function toAuthResponse(user: User, accessToken: string): AuthResponse {
  return {
    user: {
      id: user.id,
      firstName: user.firstName,
      lastName: user.lastName,
      email: user.email,
      emailVerifiedAt: user.emailVerifiedAt?.toISOString() ?? null,
      imgUrl: user.imgUrl,
      createdAt: user.createdAt.toISOString(),
      updatedAt: user.updatedAt.toISOString(),
    },
    accessToken,
  };
}
