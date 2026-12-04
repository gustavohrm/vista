import { cpSync, rmSync } from "node:fs";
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
const HEADERS = fileURLToPath(new URL("./src/public/_headers", import.meta.url));

// The app's Worker serves `dist/`, which holds only the app, under `app/`, and the security headers at its root,
// where Cloudflare reads `_headers`. The site is a Worker of its own, built in `apps/site` (docs/specs/site.md).
// The build starts from an empty `dist/`, so no file from an older build is deployed.
function withHeaders(): Plugin {
  return {
    name: "vista-headers",
    apply: "build",
    buildStart() {
      rmSync(DIST, { recursive: true, force: true });
    },
    closeBundle() {
      cpSync(HEADERS, `${DIST}/_headers`);
    },
  };
}

export default defineConfig(({ command }) => ({
  root: "src",
  base: "/app/",
  // The manifest and the icons belong to the site. In development the dev server serves them from the site's
  // public folder, under the base; in production the site's Worker serves them.
  publicDir: command === "serve" ? "../../site/public" : false,
  build: {
    outDir: "../dist/app",
    emptyOutDir: false,
  },
  plugins: [react(), tailwindcss(), iconsPlugin, withHeaders()],
  // The search index's worker loads each format's reader on demand, which needs module output.
  worker: { format: "es" },
}));
