import * as z from "zod";

export const createUserSettingsSchema = z.strictObject({
  baseCurrency: z.string().trim().min(1).max(5)
    .refine((code) => !code.includes("\0"), "Currency code must not contain null characters"),
});

export type CreateUserSettingsInput = z.infer<typeof createUserSettingsSchema>;
export const onboardingSchema = z.object({
  firstName: z.string().trim().min(1, "firstName can't be empty")
    .max(40, "firstName must be at most 40 characters"),
  lastname: z.string().trim().max(40, "lastname must be at most 40 characters")
    .optional().transform((name) => name || null),
  currencyCode: z.enum(["IDR", "USD"], "Please choose a currency").optional(),
});

export type OnboardingInput = z.infer<typeof onboardingSchema>;

export const updateProfileSchema = z.strictObject({
  firstName: onboardingSchema.shape.firstName.optional(),
  lastName: z.string().trim().max(40, "lastName must be at most 40 characters")
    .nullable().transform((name) => name || null).optional(),
}).refine(({ firstName, lastName }) => firstName !== undefined || lastName !== undefined, {
  message: "Provide firstName or lastName",
});

export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;

