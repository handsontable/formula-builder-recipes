import { defineConfig, devices } from "@playwright/test";
import { EXAMPLES } from "./tests/examples";

export default defineConfig({
  testDir: "./tests",
  fullyParallel: true,
  retries: 0,
  reporter: "list",
  use: { trace: "on-first-retry" },
  webServer: EXAMPLES.map((example) => ({
    command: example.devCommand,
    url: example.url,
    reuseExistingServer: !process.env.CI,
    timeout: example.bootTimeoutMs ?? 60_000,
    cwd: "..",
  })),
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 3200 } },
    },
  ],
});
