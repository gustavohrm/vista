import { fileURLToPath } from "node:url";

import { defineConfig } from "vitest/config";

import { docsRoot } from "./src/build/docs-root";

// Unit tests for the site's files. Its pages are covered by the browser tests in `apps/web/tests/`, which
// serve the site and the app together.
export default defineConfig({
  // The tests read the docs' sources from the working tree.
  plugins: [docsRoot(fileURLToPath(new URL("../../", import.meta.url)))],
  test: {
    name: "site",
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
});
