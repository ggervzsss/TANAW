import process from "node:process";
import { defineConfig, devices } from "@playwright/test";

const webUrl = process.env.TANAW_E2E_WEB_URL ?? "http://127.0.0.1:5176";
const apiUrl = process.env.TANAW_E2E_API_URL ?? "http://127.0.0.1:8011";
const web = new URL(webUrl);
const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  // Design review screenshots run only through `npm run capture:design`, which sets TANAW_DESIGN_CAPTURE.
  grepInvert: process.env.TANAW_DESIGN_CAPTURE ? undefined : /@design-capture/,
  timeout: 30_000,
  expect: { timeout: 8_000 },
  reporter: [["list"]],
  use: {
    ...devices["Desktop Chrome"],
    baseURL: webUrl,
    headless: true,
    launchOptions: executablePath ? { executablePath } : undefined,
    trace: "retain-on-failure",
  },
  webServer: {
    command: `npm run build && npm run preview -- --host ${web.hostname} --port ${web.port || "5176"}`,
    url: webUrl,
    reuseExistingServer: true,
    timeout: 120_000,
    env: {
      ...process.env,
      VITE_API_BASE_URL: apiUrl,
      VITE_CARTO_BASEMAP_API_KEY: "carto-e2e-test-key",
    },
  },
});
