import { defineConfig } from "@playwright/test";

import base from "./playwright.config";

// Takes the site's screenshots of the app (`pnpm --filter=@vista/web screenshots`) against the same local
// Worker the end-to-end tests use. Not part of `test:e2e`: it writes files into `apps/site/src/assets/`.
export default defineConfig({
  ...base,
  testDir: "./tests/screenshots",
  testMatch: "*.screenshots.ts",
  timeout: 120_000,
  use: { ...base.use, trace: "off" },
  projects: [{ name: "chromium" }],
});
