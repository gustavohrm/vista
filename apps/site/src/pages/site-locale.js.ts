import type { APIRoute } from "astro";

import { DEFAULT_LOCALE } from "../i18n/locales";
import { publishedVersions } from "../lib/changelog";
import { docsIn } from "../lib/docs";
import { localeScriptSource, redirectPages } from "../lib/locale-redirect";

// The language redirect, a file on the site's origin because the content security policy allows no inline
// script. Every page with a version in each language loads it first in `<head>`.
export const GET: APIRoute = async () => {
  const docs = await docsIn(DEFAULT_LOCALE);
  const source = localeScriptSource(
    redirectPages(
      docs.map((doc) => doc.slug),
      publishedVersions(),
    ),
  );
  return new Response(source, { headers: { "content-type": "text/javascript; charset=utf-8" } });
};
