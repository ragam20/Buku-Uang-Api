import dotenv from "dotenv"
import * as z from "zod"

dotenv.config()

const frontendOrigin = z.string()
  .trim()
  .regex(/^https?:\/\/[^\s/?#@*\\]+\/?$/i, "Expected an HTTP(S) origin without a path or wildcard")
  .pipe(z.url())
  .transform((url) => new URL(url).origin)
  .refine((origin) => !origin.includes("*"), "Wildcard origins are not allowed")

const envSchema = z.object({
  APP_ENV: z.enum(["dev", "development", "prod", "production"]).default("dev"),
  APP_PORT: z.coerce.number().int().positive().default(3000),

  DATABASE_URL: z.url().default("postgresql://buku_dev:buku_dev_pass@postgres:5432/buku_uang_dev_db"),

  JWT_SECRET: z.string(),
  JWT_EXP: z.string(),
  JWT_AUD: z.string(),
  JWT_ISS: z.string(),

  REDIS_URL: z.url().default("redis://redis:6379"),
  REDIS_TLS: z.preprocess(
    (value) => value === "" ? undefined : value,
    z.stringbool().default(false),
  ),

  SMTP_PORT: z.preprocess(
    (value) => value === "" ? undefined : value,
    z.coerce.number().int().min(1).max(65535).optional(),
  ),
  SMTP_HOST: z.string().trim().default(""),
  SMTP_USER: z.string().trim().default(""),
  SMTP_PASS: z.string().default(""),
  SMTP_FROM: z.preprocess(
    (value) => value === "" ? undefined : value,
    z.string().trim().pipe(z.email()).optional(),
  ),
  SMTP_TLS: z.preprocess(
    (value) => value === "" ? undefined : value,
    z.stringbool().default(false),
  ),

  GOOGLE_CLIENT_ID: z.string().trim().default(""),
  GOOGLE_CLIENT_SECRET: z.string().trim().default(""),
  FRONTEND_ORIGINS: z.string()
    .transform((value) => value.split(","))
    .pipe(z.array(frontendOrigin).min(1)),
})

const parse = envSchema.safeParse({
  ...process.env,
  FRONTEND_ORIGINS: process.env.FRONTEND_ORIGINS || process.env.FRONTEND_ORIGIN,
})

if (!parse.success) {
  throw new Error(`
    Invalid env provide.
    The following variables are missing or invalid: 
    ${Object.entries(parse.error.flatten().fieldErrors).map(([k, v]) => {
    return `- ${k}:${v}`
  }).join("\n")}`);
}

const env = parse.data;

export { env }
