import type { CookieOptions, NextFunction, Request, Response } from "express";
import { env } from "../config/env.js";
import type { IAuthService } from "../services/auth.service.js";
import * as authRequest from "../requests/index.js";
import { successResponse } from "../responses/base.response.js";
import { isDev } from "../utils/app.utils.js";
import { HttpException } from "../exceptions/http.execption.js";
import type { RefreshTokenResponse, RegisterResponse } from "../responses/auth.response.js";
import type { RegisterResult } from "../types/auth.types.js";

export class AuthController {
  REFRESH_TOKEN = "refresh_token";
  REFRESH_TOKEN_PATH = "/api/auth";

  constructor(private readonly authService: IAuthService) { }

  loginByGoogle = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const origin = this.requireFrontendOrigin(req);
      const request = authRequest.loginByGoogleSchema.parse(req.body);
      if (req.get("X-Requested-With")?.toLowerCase() !== "xmlhttprequest") {
        throw new HttpException(403, "Invalid Google sign-in request");
      }

      const result = await this.authService.loginByGoogle(request, origin);

      this.addTokenToCookies(res, result.refreshToken, result.expiresAt);

      res.status(200).json(successResponse({ accessToken: result.accessToken }));
    } catch (error) {
      next(error);
    }
  };

  refreshToken = async (req: Request, res: Response) => {
    this.requireFrontendOrigin(req);
    const refToken = this.getRefreshToken(req);

    const result = await this.authService.refreshToken(refToken);

    this.addTokenToCookies(res, result.refreshToken, result.expiresAt);

    res.status(200).json(successResponse({ accessToken: result.accessToken } as RefreshTokenResponse))
  };

  revokeSession = async (req: Request, res: Response) => {
    this.requireFrontendOrigin(req);
    const refToken = this.getRefreshToken(req);

    await this.authService.revokeToken(refToken);

    this.removeTokenFromCookies(res);

    res.status(200).json(successResponse(true))
  };

  register = async (req: Request, res: Response, next: NextFunction) => {
    try {
      this.requireFrontendOrigin(req);
      const request = authRequest.registerSchema.parse(req.body);

      const result = await this.authService.register(request);

      this.addTokenToCookies(res, result.refreshToken, result.expiresAt);

      res.status(201).json(successResponse(this.toRegisterResponse(result)));
    } catch (error) {
      next(error);
    }
  };

  loginByUsername = async (req: Request, res: Response, next: NextFunction) => {
    try {
      this.requireFrontendOrigin(req);
      const request = authRequest.loginByUsernameSchema.parse(req.body);
      const result = await this.authService.loginByUsername(request);

      this.addTokenToCookies(res, result.refreshToken, result.expiresAt);

      res.status(200).json(successResponse({ accessToken: result.accessToken }));
    } catch (error) {
      next(error);
    }
  };

  loginByEmail = async (req: Request, res: Response, next: NextFunction) => {
    try {
      this.requireFrontendOrigin(req);
      const request = authRequest.loginByEmailSchema.parse(req.body);
      const result = await this.authService.loginByEmail(request);

      this.addTokenToCookies(res, result.refreshToken, result.expiresAt);

      res.status(200).json(successResponse({ accessToken: result.accessToken }));
    } catch (error) {
      next(error);
    }
  };

  requestOtp = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const request = authRequest.requestOtpSchema.parse(req.body);
      const challenge = await this.authService.requestOtp(request);
      res.status(201).json(successResponse(challenge));
    } catch (error) {
      next(error);
    }
  };

  verifyOtp = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const request = authRequest.verifyOtpSchema.parse(req.body);
      const verification = await this.authService.verifyOtp(request);
      res.status(200).json(successResponse(verification));
    } catch (error) {
      next(error);
    }
  };

  private requireFrontendOrigin(req: Request): string {
    const origin = req.get("Origin");
    if (!origin || !env.FRONTEND_ORIGINS.includes(origin)) {
      throw new HttpException(403, "Invalid request origin");
    }
    return origin;
  }

  private refreshCookieOptions(): CookieOptions {
    const dev = isDev();
    return {
      httpOnly: true,
      secure: !dev,
      sameSite: dev ? "lax" : "none",
      path: this.REFRESH_TOKEN_PATH,
    };
  }

  private removeTokenFromCookies(res: Response) {
    res.clearCookie(this.REFRESH_TOKEN, this.refreshCookieOptions());
  }

  private addTokenToCookies(res: Response, refToken: string, expiresAt: Date) {
    res.cookie(this.REFRESH_TOKEN, refToken, {
      ...this.refreshCookieOptions(),
      expires: expiresAt,
    });
  }

  private getRefreshToken(req: Request): string {
    const token = req.cookies[this.REFRESH_TOKEN];

    if (typeof token !== "string" || !token) {
      throw new HttpException(401, "Refresh token is required");
    }

    return token;
  }


  private toRegisterResponse(result: RegisterResult): RegisterResponse {
    return {
      user: {
        id: result.user.id,
        firstName: result.user.firstName,
        lastName: result.user.lastName,
        username: result.user.username,
        email: result.user.email,
        emailVerifiedAt: result.user.emailVerifiedAt?.toISOString() ?? null,
        imgUrl: result.user.imgUrl,
        onboardingAt: result.user.onboardingCompletedAt?.toISOString() ?? null,
        createdAt: result.user.createdAt.toISOString(),
        updatedAt: result.user.updatedAt.toISOString(),
      },
      accessToken: result.accessToken,
    };
  }
}
