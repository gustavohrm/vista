import type { APIRoute } from "astro";

import { localeScriptSource } from "../lib/locale-redirect";

// The language redirect, a file on the site's origin because the content security policy allows no inline
// script. Every page with a version in each language loads it first in `<head>`.
export const GET: APIRoute = () =>
  new Response(localeScriptSource(), { headers: { "content-type": "text/javascript; charset=utf-8" } });
