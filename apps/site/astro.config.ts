import { renameSync, rmdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

import lucide from "@codenhub/icons/data/lucide";
import viteIcons from "@codenhub/icons/vite";
import tailwindcss from "@tailwindcss/vite";
import type { AstroIntegration } from "astro";
import { defineConfig } from "astro/config";

import { docsRoot } from "./src/build/docs-root";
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
  integrations: [localeNotFoundPages()],
  vite: {
    plugins: [
      // The docs' sources are read from the working tree.
      docsRoot(fileURLToPath(new URL("../../", import.meta.url))),
      tailwindcss(),
      // Every literal `<i class="ic-…">` becomes an inline `<svg>` at build time, as in the app.
      viteIcons({ mode: "svg", defaultPrefix: "lucide", families: [lucide] }),
    ],
  },
});
