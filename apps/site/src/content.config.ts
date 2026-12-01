import { glob } from "astro/loaders";
import { z } from "astro/zod";
import { defineCollection } from "astro:content";

// The docs' guides, one folder per language with the same file names, so `en/search.md` and `pt-BR/search.md`
// are one guide at `/docs/search/` and `/pt-BR/docs/search/`. Each starts with its `# ` title.
const guides = defineCollection({
  // The id is the path as written, `pt-BR/search`: the default lowercases it.
  loader: glob({
    pattern: "*/*.md",
    base: "./src/content/guides",
    generateId: ({ entry }) => entry.replace(/\.md$/, ""),
  }),
  schema: z.object({
    title: z.string(),
    description: z.string(),
    order: z.number().int(),
  }),
});

export const collections = { guides };
