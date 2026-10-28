import { defineConfig, devices } from "@playwright/test";

// Con E2E_BASE_URL se prueba la versión publicada en lugar de una compilación local.
const externalBaseURL = process.env.E2E_BASE_URL;

export default defineConfig({
  testDir: "./e2e",
  timeout: 60_000,
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  use: {
    baseURL: externalBaseURL ?? "http://localhost:4173/",
    locale: "es-ES",
    timezoneId: "Europe/Madrid",
    trace: "retain-on-failure",
  },
  webServer: externalBaseURL
    ? undefined
    : {
        command: "npm run build && npm run preview",
        url: "http://localhost:4173/",
        reuseExistingServer: false,
        timeout: 180_000,
      },
  projects: [
    { name: "iPhone 14 Pro", use: { ...devices["iPhone 14 Pro"] } },
    { name: "iPhone SE", use: { ...devices["iPhone SE (3rd gen)"] }, testMatch: /layout\.spec\.ts/ },
    { name: "iPhone 15 Pro Max", use: { ...devices["iPhone 15 Pro Max"] }, testMatch: /layout\.spec\.ts/ },
  ],
});
