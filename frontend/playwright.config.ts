import { defineConfig, devices } from "@playwright/test";

// runs against the production build served by the real api, so headers, prerendered pages and server fallbacks are all in play
const PORT = 8123;

export default defineConfig({
  testDir: "e2e",
  // ci skips the specs that need the downloaded ai and ocr models, since fetching and quantizing them takes most of the run
  testIgnore: process.env.E2E_SKIP_AI ? ["**/ai.spec.ts", "**/ai-tools.spec.ts", "**/ocr.spec.ts"] : undefined,
  globalSetup: "./e2e/setup.ts",
  timeout: 120_000,
  expect: { timeout: 60_000 },
  fullyParallel: false,
  workers: 1,
  reporter: process.env.CI ? "github" : "list",
  use: { baseURL: `http://127.0.0.1:${PORT}`, acceptDownloads: true, trace: "off", ...devices["Desktop Chrome"] },
  webServer: {
    command: `uv run uvicorn main:app --host 127.0.0.1 --port ${PORT}`,
    cwd: "..",
    url: `http://127.0.0.1:${PORT}/health`,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
