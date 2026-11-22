import nodemailer from "nodemailer";
import * as z from "zod";
import { env } from "../config/env.js";

const from = env.SMTP_FROM ?? z.email().safeParse(env.SMTP_USER).data;
const credentialsComplete = Boolean(env.SMTP_USER) === Boolean(env.SMTP_PASS);

export const smtpTransport = env.SMTP_HOST && from && credentialsComplete
  ? nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT ?? (env.SMTP_TLS ? 465 : 587),
    secure: env.SMTP_TLS,
    requireTLS: !env.SMTP_TLS,
    ...(env.SMTP_USER && { auth: { user: env.SMTP_USER, pass: env.SMTP_PASS } }),
  }, { from })
  : null;

export type SmtpTransport = typeof smtpTransport;

export type SendOtpEmailInput = {
  to: string;
  code: string;
  title?: string;
  subject?: string;
  validForMinutes: number;
  message?: string;
}

export type SendOtpEmailResult = {
  messageId: string;
}
