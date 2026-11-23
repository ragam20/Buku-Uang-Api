import * as z from "zod";

export const createUserSettingsSchema = z.strictObject({
  baseCurrency: z.string().trim().min(1).max(5)
    .refine((code) => !code.includes("\0"), "Currency code must not contain null characters"),
});

export type CreateUserSettingsInput = z.infer<typeof createUserSettingsSchema>;
