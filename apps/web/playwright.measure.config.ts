import { defineConfig } from "@playwright/test";

import base from "./playwright.config";

// Measures how the app performs on large inputs (`pnpm --filter=@vista/web measure`) against the same local
// Worker the end-to-end tests use. Not part of `test:e2e`: it reports timings rather than checking behaviour,
// and its numbers only mean something on the machine a limit is chosen for.
export default defineConfig({
  ...base,
  testDir: "./tests/measure",
  testMatch: "*.measure.ts",
  timeout: 120_000,
  retries: 0,
  workers: 1,
  fullyParallel: false,
  use: { ...base.use, trace: "off", video: "off", screenshot: "off" },
});
