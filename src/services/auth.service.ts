import { createHmac, randomInt, randomUUID } from "node:crypto";
import { compare, hash } from "bcryptjs";
import { env } from "../config/env.js";
import { HttpException } from "../exceptions/http.execption.js";
import type { IAuthOtpRepository } from "../repositories/auth-otp.repository.js";
import type { IAuthRepository } from "../repositories/auth.repository.js";
import type { LoginInput, RegisterInput, RequestOtpInput, VerifyOtpInput } from "../requests/index.js";
import type { AuthResponse, OtpChallengeResponse, RegisterResponse, VerifyOtpResponse } from "../responses/index.js";
import type { User } from "../types/user.types.js";
import { signEmailVerificationToken, signToken, verifyEmailVerificationToken } from "../utils/jtw.utils.js";
import type { IMailService } from "./mail.service.js";

// Reduces login timing differences when no password hash is available.
const dummyPasswordHash = "$2b$12$moOQ5Cny77VlH.72GqWwC.wQSx3mxFRGPDtRbuMvH8XIa3VBiNHnS";
// OTPs expire after five minutes.
const otpLifetimeMs = 5 * 60 * 1000;
// Derives an OTP-specific HMAC key from the JWT secret.
const otpHashKey = createHmac("sha256", env.JWT_SECRET).update("buku-uang:verify-email-otp:v1").digest();

export interface IAuthService {
  register: (input: RegisterInput) => Promise<RegisterResponse>;
  loginByUsername: (input: LoginInput) => Promise<AuthResponse>;
  loginByEmail: (input: LoginInput) => Promise<AuthResponse>;
  requestOtp: (input: RequestOtpInput) => Promise<OtpChallengeResponse>;
  verifyOtp: (input: VerifyOtpInput) => Promise<VerifyOtpResponse>;
}

export class AuthService implements IAuthService {
  constructor(
    private readonly authRepo: IAuthRepository,
    private readonly otpRepo: IAuthOtpRepository,
    private readonly mailService: IMailService,
  ) { }

  public async register(input: RegisterInput): Promise<RegisterResponse> {
    const { email, emailVerificationToken } = input;
    let emailVerifiedAt: Date | null = null;
    if (email !== undefined || emailVerificationToken !== undefined) {
      if (!email || !emailVerificationToken) {
        throw new HttpException(400, "Email and email verification token are required together");
      }
      try {
        emailVerifiedAt = await verifyEmailVerificationToken(emailVerificationToken, email);
      } catch {
        throw new HttpException(400, "Invalid or expired email verification token");
      }
    }

    const passwordHash = await hash(input.password, 12);
    const id = randomUUID();
    const accessToken = await signToken({ uid: id, email: email ?? null });
    const user = await this.authRepo.register({
      id,
      firstName: input.firstName,
      lastName: input.lastName ?? null,
      email: email ?? null,
      emailVerifiedAt,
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

  public async requestOtp({ email }: RequestOtpInput): Promise<OtpChallengeResponse> {
    const id = randomUUID();
    const code = randomInt(1_000_000).toString().padStart(6, "0");
    const codeHash = hashOtp(id, email, code);
    const expiresAt = Date.now() + otpLifetimeMs;

    let created: boolean;
    try {
      created = await this.otpRepo.createChallenge({ id, email, codeHash, expiresAt });
    } catch {
      throw new HttpException(503, "OTP service is unavailable");
    }
    if (!created) {
      throw new HttpException(429, "An OTP was already requested for this email. Try again after it expires.");
    }

    try {
      if (Date.now() < expiresAt) {
        await this.mailService.sendOtpEmail({
          to: email,
          code,
          validForMinutes: otpLifetimeMs / 60_000,
        });
        if (Date.now() < expiresAt) {
          return { id, email, expiresAt };
        }
      }
    } catch {
      // Release the challenge below so the caller can request another code.
    }

    try {
      await this.otpRepo.deleteChallenge(email, id);
    } catch {
      // Redis will expire the challenge if cleanup fails.
    }
    throw new HttpException(503, "OTP could not be delivered");
  }

  public async verifyOtp({ id, email, code }: VerifyOtpInput): Promise<VerifyOtpResponse> {
    const codeHash = hashOtp(id, email, code);
    let result;
    try {
      result = await this.otpRepo.verifyChallenge(email, id, codeHash);
    } catch {
      throw new HttpException(503, "OTP service is unavailable");
    }

    switch (result) {
      case "verified":
        return { status: "verified", emailVerificationToken: await signEmailVerificationToken(email) };
      case "invalid":
        throw new HttpException(400, "Invalid OTP code");
      case "unavailable":
        throw new HttpException(410, "OTP challenge is no longer available");
      case "locked":
        throw new HttpException(429, "Too many incorrect OTP attempts");
    }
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

function hashOtp(id: string, email: string, code: string): string {
  return createHmac("sha256", otpHashKey).update(JSON.stringify([id, email, code])).digest("hex");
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
