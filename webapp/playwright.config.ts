import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  timeout: 60_000,
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  use: {
    baseURL: "http://localhost:4173/",
    locale: "es-ES",
    timezoneId: "Europe/Madrid",
    trace: "retain-on-failure",
  },
  webServer: {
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
