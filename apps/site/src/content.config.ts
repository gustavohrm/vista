import { existsSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { glob } from "astro/loaders";
import { z } from "astro/zod";
import { defineCollection } from "astro:content";
import root from "virtual:vista/docs-root";

import { docIdFor, FEATURE_DOC_FOLDERS } from "./lib/docs-sources";

// Every docs page starts with its `# ` title.
const schema = z.object({
  title: z.string(),
  description: z.string(),
  order: z.number().int(),
});

// The site's own guides, one folder per language with the same file names, so `en/getting-started.md` and
// `pt-BR/getting-started.md` are one guide at `/docs/getting-started/` and `/pt-BR/docs/getting-started/`.
const guides = defineCollection({
  // The id is the path as written, `pt-BR/getting-started`: the default lowercases it.
  loader: glob({
    pattern: "*/*.md",
    base: "./src/content/guides",
    generateId: ({ entry }) => entry.replace(/\.md$/, ""),
  }),
  schema,
});

// The feature docs of one `docs/` folder: English at its root, each translation under its locale, with the
// same ids as the guides', `pt-BR/search`. A folder that doesn't exist holds none, without the warning the
// glob loader gives for a missing folder.
function featureDocs(folder: (typeof FEATURE_DOC_FOLDERS)[number]) {
  const base = pathToFileURL(join(root, folder));
  return defineCollection({
    loader: existsSync(base)
      ? glob({ pattern: "**/*.md", base, generateId: ({ entry }) => docIdFor(entry) })
      : () => [],
    schema,
  });
}

const [app, native, web] = FEATURE_DOC_FOLDERS;

export const collections = {
  guides,
  appDocs: featureDocs(app),
  nativeDocs: featureDocs(native),
  webDocs: featureDocs(web),
};
