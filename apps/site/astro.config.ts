import { defineConfig } from "astro/config";

// The public site: the landing page at `/`, the docs under `/docs/`, and the 404 page, as static HTML with no
// client JavaScript unless a page needs some (docs/specs/site.md). `apps/web` serves this output at the
// root, with the web app under `/app/`.
export default defineConfig({
  site: "https://vista.coden.dev",
  output: "static",
  // Linked from each page's `<head>` rather than inlined, so the pages need no inline style in the content
  // security policy.
  build: { inlineStylesheets: "never" },
});
