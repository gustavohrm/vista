import { mkdtempSync, renameSync, rmdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import lucide from "@codenhub/icons/data/lucide";
import viteIcons from "@codenhub/icons/vite";
import tailwindcss from "@tailwindcss/vite";
import type { AstroIntegration } from "astro";
import { defineConfig } from "astro/config";

import { docsRoot } from "./src/build/docs-root";
import { checkOutReleasedDocs } from "./src/build/released-docs";
import { SITE_LOCALES } from "./src/i18n/locales";

// Each language's 404 page is rendered as `{locale}/404/index.html`, the folder Astro gives every route. The
// Worker's `404-page` handling serves the nearest `404.html` up a missing path, so the file is moved to
// `{locale}/404.html`, where an address under `/pt-BR/` finds the Portuguese page. English's is `404.astro`,
// which Astro writes as `404.html` itself.
function localeNotFoundPages(): AstroIntegration {
  return {
    name: "vista-locale-not-found",
    hooks: {
      "astro:build:done": ({ dir }) => {
        for (const locale of SITE_LOCALES.slice(1)) {
          renameSync(
            fileURLToPath(new URL(`${locale}/404/index.html`, dir)),
            fileURLToPath(new URL(`${locale}/404.html`, dir)),
          );
          rmdirSync(fileURLToPath(new URL(`${locale}/404/`, dir)));
        }
      },
    },
  };
}

const REPOSITORY = fileURLToPath(new URL("../../", import.meta.url));

/** The value of `VISTA_SITE_DOCS` that builds the docs from the working tree rather than the released tag. */
const WORKING_TREE = "working-tree";

// Where the feature docs and the changelog are read from (docs/specs/site.md, "The docs' sources"). A build
// reads them from the tag of the version `https://vista.coden.dev/releases/latest.json` serves, so a merge to
// `main` publishes nothing unreleased; a failure to read it fails the build. `astro dev` reads the working
// tree. So does a build with `VISTA_SITE_DOCS=working-tree`, for the checks and the browser tests, which
// build the site to test it rather than to publish it; a deploy never sets it.
function docsSource(): AstroIntegration {
  return {
    name: "vista-docs-source",
    hooks: {
      "astro:config:setup": async ({ command, updateConfig, logger }) => {
        const override = process.env["VISTA_SITE_DOCS"];
        if (override !== undefined && override !== WORKING_TREE) {
          throw new Error(`VISTA_SITE_DOCS is "${override}"; the only value it takes is "${WORKING_TREE}".`);
        }
        let root = REPOSITORY;
        if (command === "build" && override === WORKING_TREE) {
          logger.warn("Reading the feature docs and the changelog from the working tree: not for a deploy.");
        } else if (command === "build") {
          const checkout = mkdtempSync(join(tmpdir(), "vista-docs-"));
          // Removed when the build ends, whether it succeeds or fails.
          process.once("exit", () => rmSync(checkout, { recursive: true, force: true }));
          const version = await checkOutReleasedDocs({ repository: REPOSITORY, into: checkout });
          logger.info(`Reading the feature docs and the changelog from v${version}.`);
          root = checkout;
        }
        updateConfig({ vite: { plugins: [docsRoot(root)] } });
      },
    },
  };
}

// The public site: the landing page, the download page, the docs, and the 404 pages, in English at the root
// and in each other language under its own prefix, as static HTML with no client JavaScript unless a page
// needs some (docs/specs/site.md). `apps/web` serves this output at the root, with the web app under `/app/`.
export default defineConfig({
  site: "https://vista.coden.dev",
  output: "static",
  trailingSlash: "always",
  // Linked from each page's `<head>` rather than inlined, so the pages need no inline style in the content
  // security policy.
  build: { inlineStylesheets: "never" },
  integrations: [docsSource(), localeNotFoundPages()],
  vite: {
    plugins: [
      tailwindcss(),
      // Every literal `<i class="ic-…">` becomes an inline `<svg>` at build time, as in the app.
      viteIcons({ mode: "svg", defaultPrefix: "lucide", families: [lucide] }),
    ],
  },
});
