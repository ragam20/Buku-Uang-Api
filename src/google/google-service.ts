import { HttpException } from "../exceptions/http.execption.js";
import type { GoogleOAuth2Client } from "./google-client.js";

export interface GoogleVerifyIDResponse {
  googleId: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
  imgUrl: string | null
  isEmailAuthoritative: boolean;
}

export interface IGoogleAuthService {
  verifyCode: (code: string, origin: string) => Promise<GoogleVerifyIDResponse>;
}

export class GoogleAuthService implements IGoogleAuthService {
  constructor(
    private readonly client: GoogleOAuth2Client,
    private readonly clientId: string,
    private readonly clientSecret: string,
  ) { }

  public async verifyCode(code: string, origin: string): Promise<GoogleVerifyIDResponse> {
    if (!this.clientId || !this.clientSecret) {
      throw new HttpException(503, "Google sign-in is unavailable");
    }

    const { tokens } = await this.client.getToken({ code, redirect_uri: origin }).catch((error: unknown) => {
      const response = error instanceof Error && "response" in error ? error.response : undefined;
      const data = response && typeof response === "object" && "data" in response ? response.data : undefined;
      if (data && typeof data === "object" && "error" in data && data.error === "invalid_grant") {
        throw new HttpException(401, "Invalid or expired Google authorization code");
      }
      throw new HttpException(503, "Google sign-in is unavailable");
    });

    if (!tokens?.id_token) {
      throw new HttpException(502, "Google sign-in returned no ID token");
    }

    return this.verifyId(tokens.id_token);
  }

  private async verifyId(idToken: string): Promise<GoogleVerifyIDResponse> {
    const ticket = await this.client.verifyIdToken({
      idToken,
      audience: this.clientId,
    }).catch(() => {
      throw new HttpException(401, "Invalid Google ID token");
    });

    const payload = ticket.getPayload();
    const email = payload?.email?.trim().toLowerCase();

    if (!payload?.sub || !email || email.length > 255 || payload.email_verified !== true) {
      throw new HttpException(401, "Invalid Google identity");
    }

    return {
      googleId: payload.sub,
      email,
      firstName: payload.given_name ?? payload.name ?? null,
      lastName: payload.family_name ?? null,
      imgUrl: payload.picture ?? null,
      isEmailAuthoritative: email.endsWith("@gmail.com") || !!payload.hd,
    }
  }
}
