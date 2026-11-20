import { pgEnum, pgTable, timestamp, uuid, varchar } from "drizzle-orm/pg-core";
import { user } from "./users.js";

export const authOTPPurposeEnum = pgEnum("auth_otp_purpose", ["login", "verify_email", "recovery"]);

export const authOTPs = pgTable("auth_otps", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .references(() => user.id, { onDelete: "cascade" }),

  email: varchar("email", { length: 255 }).notNull(),

  codeHash: varchar("code_hash", { length: 255 }).notNull(),

  purpose: authOTPPurposeEnum().notNull(),

  revokeAt: timestamp("revoke_at", {
    withTimezone: true,
  }),

  expiresAt: timestamp("expires_at", {
    withTimezone: true,
  }).notNull(),

  consumedAt: timestamp("consumed_at", {
    withTimezone: true,
  }),

  createdAt: timestamp("created_at", {
    withTimezone: true,
  }).notNull().defaultNow(),
})
