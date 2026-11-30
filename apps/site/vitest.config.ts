import { defineConfig } from "vitest/config";

// Unit tests for the site's files. Its pages are covered by the browser tests in `apps/web/tests/`, which
// serve the site and the app together.
export default defineConfig({
  test: {
    name: "site",
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
});
