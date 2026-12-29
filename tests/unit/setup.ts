// Load before modules that validate environment variables or derive keys at import time.
Object.assign(process.env, {
  APP_ENV: "dev",
  TZ: "UTC",
  JWT_SECRET: "unit-test-only-signing-key-never-use-in-production",
  JWT_EXP: "15m",
  JWT_ISS: "unit-tests",
  JWT_AUD: "unit-tests",
  FRONTEND_ORIGINS: "https://app.example.test,https://other.example.test",
  DOTENV_CONFIG_QUIET: "true",
});
