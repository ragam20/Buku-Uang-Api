import { randomUUID } from "node:crypto";
import { hash } from "bcryptjs";
import type { IAuthRepository } from "../repositories/auth.repository.js";
import type { RegisterInput } from "../requests/index.js";
import type { RegisterResponse } from "../responses/index.js";
import { signToken } from "../utils/jtw.utils.js";

export interface IAuthService {
  register: (input: RegisterInput) => Promise<RegisterResponse>;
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
}
