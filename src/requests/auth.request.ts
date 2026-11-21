import { truncates } from "bcryptjs";
import * as z from "zod";

export const registerSchema = z.object({
  firstName: z.string().trim().min(1, "firstName can't be empty")
    .max(40, "firstName must be at most 40 characters"),
  username: z.string().trim().min(5, "username must be at least 5 characters")
    .max(100, "username must be at most 100 characters"),
  password: z.string().min(6, "password must be at least 6 characters")
    .refine((password) => !truncates(password), "password must be at most 72 bytes"),
  confirmPassword: z.string().min(1, "confirmPassword can't be empty"),
}).refine(({ password, confirmPassword }) => password === confirmPassword, {
  path: ["confirmPassword"],
  message: "Passwords do not match",
});
export type RegisterInput = z.infer<typeof registerSchema>;
