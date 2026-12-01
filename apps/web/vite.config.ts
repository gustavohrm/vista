import { cpSync, existsSync, rmSync } from "node:fs";
import { fileURLToPath } from "node:url";

import lucide from "@codenhub/icons/data/lucide";
import simpleIcons from "@codenhub/icons/data/simple-icons";
import viteIcons from "@codenhub/icons/vite";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

const iconsPlugin = viteIcons({
  mode: "svg",
  defaultPrefix: "lucide",
  // simple-icons only for brand marks, such as the GitHub logo in About.
  families: [lucide, simpleIcons],
});

const DIST = fileURLToPath(new URL("./dist", import.meta.url));
const SITE_DIST = fileURLToPath(new URL("../site/dist", import.meta.url));
const HEADERS = fileURLToPath(new URL("./src/public/_headers", import.meta.url));

// The Worker serves one asset folder: the site (`apps/site`, built first by this package's `build` script) at
// its root and the app under `/app/` (docs/specs/site.md). So the build starts from an empty `dist/`, writes
// the app to `dist/app/`, and copies the site and the security headers, which cover both, to the root.
function withSite(): Plugin {
  return {
    name: "vista-with-site",
    apply: "build",
    buildStart() {
      if (!existsSync(SITE_DIST)) {
        this.error("apps/site/dist is missing: build the site first, with `pnpm --filter=@vista/web build`.");
      }
      rmSync(DIST, { recursive: true, force: true });
    },
    closeBundle() {
      cpSync(SITE_DIST, DIST, { recursive: true });
      cpSync(HEADERS, `${DIST}/_headers`);
    },
  };
}

export default defineConfig(({ command }) => ({
  root: "src",
  base: "/app/",
  // The manifest and the icons belong to the site. In development the dev server serves them from the site's
  // public folder, under the base; a build gets them with the site.
  publicDir: command === "serve" ? "../../site/public" : false,
  build: {
    outDir: "../dist/app",
    emptyOutDir: false,
  },
  plugins: [react(), tailwindcss(), iconsPlugin, withSite()],
  // The search index's worker loads each format's reader on demand, which needs module output.
  worker: { format: "es" },
}));
