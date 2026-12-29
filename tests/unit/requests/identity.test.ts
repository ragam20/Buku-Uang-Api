import assert from "node:assert/strict";
import { test } from "node:test";
import { ZodError } from "zod";
import {
  loginByEmailSchema, loginByGoogleSchema, loginByUsernameSchema, registerSchema, requestOtpSchema, verifyOtpSchema,
} from "../../../src/requests/auth.request.js";
import { createUserSettingsSchema, onboardingSchema, updateProfileSchema } from "../../../src/requests/user.request.js";

test("registration requires matching passwords within bcrypt's 72-byte input limit", () => {
  const password = "é".repeat(36);
  const input = { firstName: "Ayu", username: "ayu01", password, confirmPassword: password };
  assert.deepEqual(registerSchema.parse({ ...input, firstName: " Ayu ", username: " ayu01 " }), input);
  for (const invalid of [
    { firstName: " " }, { firstName: "a".repeat(41) }, { username: "abc" }, { username: "a".repeat(101) },
    { confirmPassword: "other" }, { password: "short", confirmPassword: "short" },
    { password: password + "a", confirmPassword: password + "a" },
  ]) {
    assert.throws(() => registerSchema.parse({ ...input, ...invalid }), ZodError);
  }
});

test("login validates the identifier for the selected method and preserves password whitespace", () => {
  const password = " test ";
  assert.deepEqual(loginByUsernameSchema.parse({ identifier: " ayu01 ", password }), { identifier: "ayu01", password });
  assert.throws(() => loginByUsernameSchema.parse({ identifier: "ay\0u", password }), ZodError);
  assert.throws(() => loginByEmailSchema.parse({ identifier: "ayu01", password }), ZodError);
  assert.throws(() => loginByEmailSchema.parse({ identifier: "ayu@example.test", password: "é".repeat(37) }), ZodError);
  assert.deepEqual(loginByGoogleSchema.parse({ code: " auth " }), { code: "auth" });
  assert.throws(() => loginByGoogleSchema.parse({ code: " " }), ZodError);
});

test("OTP validation normalizes the email and UUID and preserves leading zeroes", () => {
  const email = "ayu@example.test";
  const id = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const input = { id: id.toUpperCase(), email: " Ayu@Example.Test ", code: "001234" };
  assert.deepEqual(requestOtpSchema.parse({ email: input.email }), { email });
  assert.deepEqual(verifyOtpSchema.parse(input), { id, email, code: "001234" });
  for (const code of [123456, "12345", "1234567", "a12345", " 123456"]) {
    assert.throws(() => verifyOtpSchema.parse({ ...input, code }), ZodError);
  }
  assert.throws(() => verifyOtpSchema.parse({ ...input, id: "invalid" }), ZodError);
  assert.throws(() => requestOtpSchema.parse({ email: "invalid" }), ZodError);
});

test("onboarding permits existing currency settings and normalizes empty last names", () => {
  assert.deepEqual(onboardingSchema.parse({ firstName: " Ayu " }), { firstName: "Ayu", lastname: null });
  for (const currencyCode of ["USD", "IDR"]) {
    assert.deepEqual(onboardingSchema.parse({ firstName: "Ayu", lastname: " ", currencyCode }), {
      firstName: "Ayu", lastname: null, currencyCode,
    });
  }
  assert.throws(() => onboardingSchema.parse({ firstName: "Ayu", currencyCode: "EUR" }), ZodError);
  assert.deepEqual(createUserSettingsSchema.parse({ baseCurrency: " USD " }), { baseCurrency: "USD" });
  assert.throws(() => createUserSettingsSchema.parse({ baseCurrency: "" }), ZodError);
  assert.throws(() => createUserSettingsSchema.parse({ baseCurrency: "US\0D" }), ZodError);
});

test("profile updates support clearing last name and require editable fields only", () => {
  assert.deepEqual(updateProfileSchema.parse({ lastName: " " }), { lastName: null });
  assert.deepEqual(updateProfileSchema.parse({ lastName: null }), { lastName: null });
  assert.deepEqual(updateProfileSchema.parse({ firstName: " Ayu " }), { firstName: "Ayu" });
  for (const input of [{}, { firstName: " " }, { lastName: "a".repeat(41) }, { firstName: "Ayu", email: "new@example.test" }]) {
    assert.throws(() => updateProfileSchema.parse(input), ZodError);
  }
});
