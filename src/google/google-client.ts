import { OAuth2Client } from "google-auth-library";
import { env } from "../config/env.js";

export const googleClient = new OAuth2Client({
  clientId: env.GOOGLE_CLIENT_ID,
  clientSecret: env.GOOGLE_CLIENT_SECRET,
  redirectUri: env.FRONTEND_ORIGIN,
});

export type GoogleOAuth2Client = typeof googleClient;
