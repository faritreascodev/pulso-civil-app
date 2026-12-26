import { defineConfig, devices } from "@playwright/test";
import { DB, TASKS, URL_BASE } from "./tests/e2e/env";

export default defineConfig({
  testDir: "tests/e2e", globalSetup: "./tests/e2e/setup.ts", fullyParallel: true, workers: process.env.CI ? 2 : 5, timeout: 40_000, retries: 0,
  outputDir: "artifacts/resultados", reporter: [["list"]], use: { baseURL: URL_BASE, locale: "es-EC", timezoneId: "America/Guayaquil", trace: "retain-on-failure" },
  projects: [
    { name: "api", testMatch: "api.spec.ts" },
    { name: "chromium", testMatch: "web.spec.ts", use: { ...devices["Pixel 7"] } },
    { name: "webkit", testMatch: "web.spec.ts", use: { ...devices["iPhone 14"] } },
    { name: "escritorio", testMatch: "web.spec.ts", grep: /@escritorio/, use: { ...devices["Desktop Chrome"], viewport: { width: 1366, height: 860 } } },
  ],
  webServer: {
    command: "npx next start -p 3100", url: `${URL_BASE}/icons/icon.svg`, reuseExistingServer: false, timeout: 60_000,
    env: {
      DATABASE_URL: DB, APP_URL: URL_BASE, APP_SECRET: "secreto-de-prueba-secreto-de-prueba-00", TASKS_SECRET: TASKS, TRUSTED_PROXIES: "1", DEMO_MODE: "true",
      SMTP_URL: process.env.TEST_SMTP_URL ?? "smtp://localhost:1026", MAIL_FROM: "Pulso Civil <avisos@example.test>", VAPID_SUBJECT: "mailto:avisos@example.test",
      VAPID_PUBLIC_KEY: "BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U", VAPID_PRIVATE_KEY: "UUxI4O8-FbRouAevSmBQ6o18hgE4nSG3qwvJTfKc-ls",
    },
  },
});
