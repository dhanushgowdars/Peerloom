import { defineConfig } from "@playwright/test";

const port = process.env.PEERLOOM_BROWSER_PORT ?? "8765";

export default defineConfig({
  testDir: "tests",
  workers: 1, // The tests share one server, and move its clock.
  forbidOnly: true,
  retries: 0,
  timeout: 60_000, // The longest journey has three people, and CI has two processors.
  reporter: "list",
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    timezoneId: "Asia/Kolkata",
    locale: "en-GB",
    trace: "retain-on-failure",
    launchOptions: {
      // Nothing outside this computer can be found, whatever the page asks for.
      args: ["--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1"],
    },
  },
  // The widths of criterion 5.2. The checks that are not about width run once.
  projects: [
    { name: "desktop", use: { viewport: { width: 1280, height: 800 } } },
    { name: "tablet", testMatch: "journeys.spec.ts", use: { viewport: { width: 768, height: 1024 } } },
    {
      name: "phone",
      testMatch: "journeys.spec.ts",
      use: { viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true },
    },
  ],
  webServer: {
    command: "uv run python -m tests.browser_server",
    cwd: "../backend",
    env: { PEERLOOM_WEB_DIR: `${import.meta.dirname}/dist` },
    url: `http://127.0.0.1:${port}/api/v1/health`,
    reuseExistingServer: false,
  },
});
