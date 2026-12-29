import assert from "node:assert/strict";
import { test } from "node:test";
import { UserService } from "../../../src/services/user.service.js";
import { now, profile, settings, stub } from "../helpers.js";

const iso = now.toISOString();
const onboarding = { firstName: "Ayu", lastname: "Sari", currencyCode: "IDR" as const };

test("profile exposes optional dates as null and active settings as ISO timestamps", async () => {
  const service = new UserService(stub({ findUserAndSettings: async () => ({ ...profile, settings: [settings] }) }));
  assert.deepEqual(await service.getProfile("user"), {
    id: "user", firstName: "Ayu", lastName: null, username: "ayu01", email: null, emailVerifiedAt: null,
    imgUrl: null, onboardingAt: null, createdAt: iso, updatedAt: iso,
    settings: [{ id: "settings", baseCurrency: "IDR", createdAt: iso, updatedAt: iso }],
  });
});

test("profile edits allow clearing a last name without replacing the first name", async () => {
  const service = new UserService(stub({
    updateProfile: async (id, input) => {
      assert.deepEqual([id, input], ["user", { lastName: null }]);
      return { firstName: "Ayu", lastName: null };
    },
  }));
  assert.deepEqual(await service.updateProfile("user", { lastName: null }), { firstName: "Ayu", lastName: null });
});

test("settings are created and read for the requested user and currency", async () => {
  const service = new UserService(stub({
    createSettings: async (id, baseCurrency) => {
      assert.equal(id, "user");
      return { ...settings, baseCurrency };
    },
    findSetting: async id => id === "user" ? settings : undefined,
  }));
  assert.deepEqual(await service.createSettings("user", { baseCurrency: "USD" }), { ...settings, baseCurrency: "USD" });
  assert.deepEqual(await service.getSettings("user"), settings);
});

test("missing profile and settings return not found", async () => {
  const service = new UserService(stub({
    findUserAndSettings: async () => undefined,
    updateProfile: async () => undefined,
    findSetting: async () => undefined,
  }));
  await assert.rejects(service.getProfile("other"), { status: 404 });
  await assert.rejects(service.updateProfile("other", { firstName: "A" }), { status: 404 });
  await assert.rejects(service.getSettings("other"), { status: 404 });
});

for (const [result, created] of [["completed", true], ["already_completed", false]] as const) {
  test(`onboarding returns the saved profile and settings for ${result}`, async () => {
    const service = new UserService(stub({
      completeOnboarding: async (...args) => {
        assert.deepEqual(args, ["user", "Ayu", "Sari", "IDR"]);
        return result;
      },
      findUserAndSettings: async () => ({
        ...profile, lastName: "Sari", emailVerifiedAt: now, onboardingCompletedAt: now, settings: [settings],
      }),
    }));
    const response = await service.onboarding("user", onboarding);
    assert.equal(response.created, created);
    assert.equal(response.profile.user.onboardingAt, iso);
    assert.equal(response.profile.user.emailVerifiedAt, iso);
    assert.ok(!Object.hasOwn(response.profile.user, "settings"));
    assert.deepEqual(response.profile.userSettings, [{ ...settings, createdAt: iso, updatedAt: iso }]);
  });
}

test("onboarding distinguishes a missing user from missing currency", async () => {
  const service = new UserService(stub({
    completeOnboarding: async id => id === "missing" ? "not_found" : "currency_required",
  }));
  await assert.rejects(service.onboarding("missing", onboarding), { status: 404 });
  await assert.rejects(service.onboarding("user", { firstName: "Ayu", lastname: null }), { status: 400 });
});
