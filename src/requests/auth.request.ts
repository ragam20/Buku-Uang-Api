import { truncates } from "bcryptjs";
import * as z from "zod";

const otpEmail = z.string().trim().toLowerCase()
  .max(255, "email must be at most 255 characters")
  .pipe(z.email("email must be a valid email address"));

export const registerSchema = z.object({
  firstName: z.string().trim().min(1, "firstName can't be empty")
    .max(40, "firstName must be at most 40 characters"),
  username: z.string().trim().min(5, "username must be at least 5 characters")
    .max(100, "username must be at most 100 characters"),
  lastName: z.string().trim().min(1, "lastName can't be empty")
    .max(40, "lastName must be at most 40 characters").optional(),
  email: otpEmail.optional(),
  emailVerificationToken: z.string().min(1, "emailVerificationToken can't be empty").optional(),
  password: z.string().min(6, "password must be at least 6 characters")
    .refine((password) => !truncates(password), "password must be at most 72 bytes"),
  confirmPassword: z.string().min(1, "confirmPassword can't be empty"),
}).refine(({ password, confirmPassword }) => password === confirmPassword, {
  path: ["confirmPassword"],
  message: "Passwords do not match",
}).refine(({ email, emailVerificationToken }) => email === undefined || emailVerificationToken !== undefined, {
  path: ["emailVerificationToken"],
  message: "Email verification is required",
}).refine(({ email, emailVerificationToken }) => emailVerificationToken === undefined || email !== undefined, {
  path: ["email"],
  message: "Email is required with an email verification token",
});
export type RegisterInput = z.infer<typeof registerSchema>;

const loginIdentifier = z.string().trim().min(1, "identifier can't be empty")
  .refine((identifier) => !identifier.includes("\0"), "identifier must not contain null characters");
const loginPassword = z.string().min(1, "password can't be empty")
  .refine((password) => !truncates(password), "password must be at most 72 bytes");

export const loginByUsernameSchema = z.object({
  identifier: loginIdentifier.max(100, "username must be at most 100 characters"),
  password: loginPassword,
});

export const loginByEmailSchema = z.object({
  identifier: loginIdentifier.max(255, "email must be at most 255 characters")
    .pipe(z.email("identifier must be a valid email address")),
  password: loginPassword,
});
export type LoginInput = z.infer<typeof loginByUsernameSchema>;

export const requestOtpSchema = z.object({ email: otpEmail });
export const verifyOtpSchema = z.object({
  id: z.uuid().transform((id) => id.toLowerCase()),
  email: otpEmail,
  code: z.string().regex(/^[0-9]{6}$/, "code must be a six-digit string"),
});
export type RequestOtpInput = z.infer<typeof requestOtpSchema>;
export type VerifyOtpInput = z.infer<typeof verifyOtpSchema>;
