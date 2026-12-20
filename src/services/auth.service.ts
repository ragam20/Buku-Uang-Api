import { createHmac, randomInt, randomUUID } from "node:crypto";
import { compare, hash } from "bcryptjs";
import { env } from "../config/env.js";
import { HttpException } from "../exceptions/http.execption.js";
import type { IAuthOtpRepository } from "../repositories/auth-otp.repository.js";
import type { IAuthRepository } from "../repositories/auth.repository.js";
import type { LoginByGoogleInput, LoginInput, RegisterInput, RequestOtpInput, VerifyOtpInput } from "../requests/index.js";
import type { OtpChallengeResponse, VerifyOtpResponse } from "../responses/index.js";
import type { User } from "../types/user.types.js";
import { signToken, hashRefreshToken, generateRefreshToken } from "../utils/token.utils.js";
import type { IMailService } from "./mail.service.js";
import type { ISessionRepository } from "../repositories/user_session.repository.js";
import type { RefreshTokenResult } from "../types/user-session.types.js";
import type { LoginResult, RegisterResult } from "../types/auth.types.js";
import type { IGoogleAuthService } from "../google/google-service.js";

// Reduces login timing differences when no password hash is available.
const dummyPasswordHash = "$2b$12$moOQ5Cny77VlH.72GqWwC.wQSx3mxFRGPDtRbuMvH8XIa3VBiNHnS";
// OTPs expire after five minutes.
const otpLifetimeMs = 5 * 60 * 1000;
// Derives an OTP-specific HMAC key from the JWT secret.
const otpHashKey = createHmac("sha256", env.JWT_SECRET).update("buku-uang:verify-email-otp:v1").digest();

const REFRESH_TOKEN_TTL = 7 * 24 * 60 * 60 * 1000; // 7 days

export interface IAuthService {
  register: (input: RegisterInput) => Promise<RegisterResult>;
  loginByUsername: (input: LoginInput) => Promise<LoginResult>;
  loginByEmail: (input: LoginInput) => Promise<LoginResult>;
  requestOtp: (input: RequestOtpInput) => Promise<OtpChallengeResponse>;
  verifyOtp: (input: VerifyOtpInput) => Promise<VerifyOtpResponse>;
  refreshToken: (token: string) => Promise<RefreshTokenResult>;
  revokeToken: (token: string) => Promise<void>;
  loginByGoogle: (input: LoginByGoogleInput, origin: string) => Promise<LoginResult>;
}

export class AuthService implements IAuthService {
  constructor(
    private readonly authRepo: IAuthRepository,
    private readonly otpRepo: IAuthOtpRepository,
    private readonly sessionRepo: ISessionRepository,
    private readonly mailService: IMailService,
    private readonly googleAuthService: IGoogleAuthService,
  ) { }

  public async loginByGoogle({ code }: LoginByGoogleInput, origin: string): Promise<LoginResult> {
    const identity = await this.googleAuthService.verifyCode(code, origin);
    const user = await this.authRepo.findOrCreateGoogleUser(identity.googleId, identity.email, {
      firstName: Array.from(identity.firstName?.trim() || "Google User").slice(0, 40).join(""),
      lastName: Array.from(identity.lastName?.trim() ?? "").slice(0, 40).join("") || null,
      imgUrl: identity.imgUrl,
      email: identity.isEmailAuthoritative ? identity.email : null,
      emailVerifiedAt: identity.isEmailAuthoritative ? new Date() : null,
    });

    if (!user) {
      throw new HttpException(409, "This email is already in use. Sign in using your existing method.");
    }

    return this.createLoginSession(user);
  }

  public async refreshToken(token: string): Promise<RefreshTokenResult> {
    const tokenHash = hashRefreshToken(token);

    const oldSession = await this.sessionRepo.findByTokenHash(tokenHash);
    if (!oldSession) {
      throw new HttpException(401, "Token not found");
    }

    if (
      !oldSession ||
      oldSession.revokedAt ||
      oldSession.expiresAt <= new Date()
    ) {
      throw new HttpException(401, "Invalid refresh token");
    }

    const user = await this.authRepo.findUserByUserId(oldSession.userId)
    if (!user) {
      throw new HttpException(401, "Invalid refresh token");
    }

    const accessToken = await signToken({ uid: user.id, email: user.email })

    const refToken = generateRefreshToken();
    const newTokenHash = hashRefreshToken(refToken);

    // sliding expiration
    const expiresAt = new Date(
      Date.now() + REFRESH_TOKEN_TTL,
    )

    const newSession = await this.sessionRepo.rotate(tokenHash, newTokenHash, expiresAt);
    if (!newSession) {
      throw new HttpException(401, "Invalid refresh token");
    }

    return {
      accessToken: accessToken,
      refreshToken: refToken,
      expiresAt: newSession.expiresAt,
    }
  }

  public async revokeToken(token: string): Promise<void> {
    await this.sessionRepo.revoke(hashRefreshToken(token));
  }

  public async register(input: RegisterInput): Promise<RegisterResult> {
    const passwordHash = await hash(input.password, 12);
    const id = randomUUID();
    const accessToken = await signToken({ uid: id, email: null });
    const user = await this.authRepo.register({
      id,
      firstName: input.firstName,
      username: input.username,
      passwordHash,
    });

    const refToken = generateRefreshToken();
    const tokenHash = hashRefreshToken(refToken);

    const session = await this.sessionRepo.create({
      userId: user.id,
      tokenHash: tokenHash,
      expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL),
    })

    return this.toRegisterResult(user, accessToken, refToken, session.expiresAt);
  }

  public async loginByUsername(input: LoginInput): Promise<LoginResult> {
    const user = await this.authRepo.findByUsername(input.identifier);
    return this.completeLogin(user, input.password);
  }

  public async loginByEmail(input: LoginInput): Promise<LoginResult> {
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
        return { status: "verified" };
      case "invalid":
        throw new HttpException(400, "Invalid OTP code");
      case "unavailable":
        throw new HttpException(410, "OTP challenge is no longer available");
      case "locked":
        throw new HttpException(429, "Too many incorrect OTP attempts");
    }
  }

  private async completeLogin(user: User | undefined, password: string): Promise<LoginResult> {
    const passwordMatches = await compare(password, user?.passwordHash || dummyPasswordHash);

    if (!user?.passwordHash || !passwordMatches) {
      throw new HttpException(401, "Invalid credentials");
    }

    return this.createLoginSession(user);
  }

  private async createLoginSession(user: User): Promise<LoginResult> {
    const accessToken = await signToken({ uid: user.id, email: user.email });

    const refToken = generateRefreshToken();
    const tokenHash = hashRefreshToken(refToken);

    const session = await this.sessionRepo.create({
      userId: user.id,
      tokenHash: tokenHash,
      expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL),
    })

    return { accessToken, refreshToken: refToken, expiresAt: session.expiresAt };
  }

  private toRegisterResult(user: User, accessToken: string, refToken: string, expiresAt: Date): RegisterResult {
    return {
      user: {
        id: user.id,
        firstName: user.firstName,
        lastName: user.lastName,
        username: user.username,
        email: user.email,
        emailVerifiedAt: user.emailVerifiedAt,
        imgUrl: user.imgUrl,
        onboardingCompletedAt: user.onboardingCompletedAt,
        createdAt: user.createdAt,
        updatedAt: user.updatedAt,
      },
      accessToken: accessToken,
      refreshToken: refToken,
      expiresAt: expiresAt,
    };
  }
}

function hashOtp(id: string, email: string, code: string): string {
  return createHmac("sha256", otpHashKey).update(JSON.stringify([id, email, code])).digest("hex");
}
