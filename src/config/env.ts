import dotenv from "dotenv"
import * as z from "zod"

dotenv.config()

const envSchema = z.object({
  APP_ENV: z.enum(["dev", "development", "prod", "production"]).default("dev"),
  APP_PORT: z.coerce.number().int().positive().default(3000),
  DATABASE_URL: z.url(),
  JWT_SECRET: z.string(),
  JWT_EXP: z.string(),
  JWT_AUD: z.string(),
  JWT_ISS: z.string(),
})

const parse = envSchema.safeParse(process.env)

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
