---
status: APPROVED
last_updated: 2026-11-30
scope: The public site at vista.coden.dev, which holds a landing page at the root, the web app under /app, and the docs under /docs. Covers where each part lives, how the site and the app are built and deployed together, what happens to existing links and installed web apps, and the routes that stay where they are.
---

# The site

This document turns `vista.coden.dev` from the web app alone into one site in three parts: a landing page at `/`, the app at `/app/`, and articles, guides, and the full changelog at `/docs/`. It is approved and partly built: the app is at `/app/`, and `apps/site` serves an English landing page and 404 page at the root. The docs, the other languages, and the language redirect are still to come.

## Current behavior

- **One Worker serves everything.** `apps/web` is deployed as the Cloudflare Worker `vista` on the custom domain `vista.coden.dev`. It serves the app from `apps/web/dist/app` at `/app/`, the site from `apps/site` at `/`, with a landing page, and a 404 page for any path without a file (`not_found_handling: "404-page"` in `apps/web/wrangler.json`). The Worker itself runs first only for `/releases/*` and `/download/*`, as [CI, Releases](../ci.md#releases) describes.
- **The app has no routes.** Nothing in `packages/app` reads or writes the URL's path. Before the move, `/`, `/workspace/example`, and any other path opened the same app in the same state. The open workspace, Settings' page, and the rest of the session are kept in browser storage, as [Workspaces](workspaces.md) describes, not in the address.
- **Browser storage belongs to the origin.** Remembered folder handles (IndexedDB) and settings (`localStorage`) belong to `https://vista.coden.dev`, whatever the path.
- **The installable web app** is described by `apps/site/public/manifest.webmanifest`, with `"id": "/"`, the identity copies installed before the move already have, and `start_url` and `scope` set to `/app/`.
- **Other things that point at the domain:** the updater's endpoint `https://vista.coden.dev/releases/latest.json` in `apps/native/src-tauri/tauri.conf.json`, its `homepage`, the canonical and Open Graph URLs in the landing page, `apps/site/src/pages/index.astro`, and the app's canonical URL, `https://vista.coden.dev/app/`, and the update setting's description in the three dictionaries.
- **Deploys.** The Worker is deployed by a release, not by a merge to `main`, as [CI, Releases](../ci.md#releases) describes.

## Direction

### Where each part lives

| Path                           | Serves                                                                                                                   |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------ |
| `/`                            | The landing page: what Vista is, a link to open the app, and the desktop downloads.                                      |
| `/app/`                        | The web app, as it is today.                                                                                             |
| `/docs/`                       | Articles, guides, and the full changelog.                                                                                |
| `/releases/*`, `/download/*`   | Unchanged. Every installed desktop app checks `/releases/latest.json`, and shared download links point at `/download/*`. |
| `/manifest.webmanifest`, icons | Unchanged paths, so an installed web app finds its manifest where it did.                                                |
| anything else                  | A 404 page that links to the landing page, the app, and the docs.                                                        |

The app stays on the same origin, not on a subdomain such as `app.vista.coden.dev`, because browser storage belongs to the origin: a new one would start every browser user with no remembered folders, workspaces, or settings. Rejected: a subdomain, for that reason.

### Building the site

The landing page and the docs are built by [Astro](https://astro.build) in a new package, `apps/site`, which outputs static HTML with no client JavaScript unless a page needs some. Astro was chosen over plain pages in the app's Vite build because the docs are expected to grow to many Markdown pages, in three languages for the changelog, and need one shared layout. Rejected: plain pages in `apps/web`'s Vite build, which keeps the dependency count lower but turns each docs page into hand-written HTML or a home-made Markdown step.

- **The docs' sources.** The changelog pages are read from `docs/changelog/`, which stays their source of truth. The site must not keep a copy, and it must parse them with `packages/app/src/domain/changelog.ts`, the reader the app and the release check share, as [the changelog spec](changelog.md#parsing) describes, so the site shows what the check accepts. Articles and guides live in `apps/site`. At launch the docs hold the full changelog only; articles and guides are added as they are written.
- **One Worker, one asset folder.** The Worker's asset folder holds the site's output at its root and the app's output under `app/`. The app is built with Vite's `base: "/app/"`, so its assets resolve under `/app/`. The desktop build in `apps/native` keeps its own configuration and is unaffected.
- **Not-found handling** changes from `single-page-application` to `404-page`. Since the app has no routes, nothing under `/app/` needs a fallback to its `index.html`.
- **Security headers.** `apps/web/src/public/_headers` and `SECURITY_HEADERS` keep applying to every path, the site's pages included. A site page that needs a looser content security policy is a decision for this spec, not a change to the headers in passing. One header changes: `Referrer-Policy` goes from `no-referrer` to `same-origin`, so a link within the site tells the page it came from the site, which [the language redirect](#the-language-redirect) needs, while other sites still learn nothing about where a visitor came from.
- **Languages.** The landing page, the docs, and the 404 page are in English, Brazilian Portuguese, and Spanish, as the app is, and each article is translated as it is written, as [Languages](languages.md) requires of interface text. Each language has its own path, `/` and `/docs/` in English and `/pt-BR/` and `/es/` before the others, so a link opens the same language for everyone and search engines can index each one. The changelog shows each version from its translated page, and the English page when there is none. Rejected: English only, with the changelog alone translated. It is cheaper per article, but it would leave the site behind the app, which the release is ordered to avoid.
- **Brand.** The site follows [the brand guidelines](../guidelines/brand.md) and uses the app's design tokens, so the landing page and the app look like one product.

### The language redirect

A visitor who opens an English page, such as `/` or a page under `/docs/`, is sent to the same page in their language, so a reader whose browser asks for Portuguese doesn't land on English. The language is, in order: the one they last read on the site, then the browser's languages in `navigator.languages`, then English, which stays where it is. The redirect follows `@codenhub/i18n`'s guide, "Detect the language on a static site", in its `docs/localized-urls.md`, with these choices:

- **Only English pages redirect.** A link to a `/pt-BR/` or `/es/` page always opens in that language, so a shared link shows everyone the same page. The address's query and fragment are kept, and the redirect uses `location.replace()`, so Back doesn't return to a page that redirects again.
- **A link within the site never redirects.** A visitor who picks English on a Portuguese page stays on English, even where browser storage is blocked and the pick can't be saved. This is what the `same-origin` referrer policy in [Building the site](#building-the-site) is for; the site's own links, its language switcher included, carry no `rel="noreferrer"`. A browser or extension that sends no referrer while storage is also blocked leaves an English page nothing to tell a site link from a visit from elsewhere, so such a visitor is sent back to their browser's language. Rejected: marking the switcher's links, such as with `?lang=en`, which would add a query to the address the redirect keeps and to links people share, for a visitor who has turned off both signals the site could use.
- **It runs before the page shows**, so an English page never flashes first. It is a small script file built with the site and loaded without `defer` or `async` in `<head>`, rather than the guide's inline script, because the content security policy allows only scripts from the site's own origin. The table from each browser language to a site language is computed at build time from the same locales as the app's, with `matchLocale()`, and a test holds the script's choice to `matchLocale()`'s for a few preference lists, as the guide recommends. [codenhub/codenhub#713](https://github.com/codenhub/codenhub/issues/713) asks the package to ship this script; if it is released first, the site uses it instead of its own. Rejected: an inline script with its hash added to the policy, which loosens the policy and changes with every build; and a redirect in the Worker from `Accept-Language`, which would need a cookie for the saved language and the Worker running before every page.
- **The site saves its language apart from the app's**, under its own `localStorage` key, `vista-site-locale`. The site saves the language of every page read, as the guide does, while the app saves only a language the user picks, and following the system while nothing is saved is what the app's _System_ entry means, as [Languages, Storage](languages.md#storage) describes. A shared key would let reading a Spanish docs page switch the app to Spanish and turn off its _System_ entry. The cost is that a language picked in the app doesn't choose the site's, and the reverse.
- **The desktop app is unaffected.** It has no site pages and keeps its own language as [Languages](languages.md) describes.

### Existing links and installed web apps

- **Old app links.** Because the app has no routes, a link such as `/workspace/example` carries nothing the app would read. Such a path gets the 404 page, which offers **Open Vista**. A redirect from each old path to the same path under `/app/` was considered and left out: it would keep the address but not open anything different, and `/app/workspace/example` would itself need a fallback that `404-page` removes. A bare redirect of every unknown path to `/app/` was rejected too, because it would also send mistyped docs links into the app.
- **The root.** `/` was the app and becomes the landing page, which links to `/app/` first. A visitor who bookmarked `/` reaches the app in one click.
- **Installed web apps.** The manifest gets `"id": "/"`, which keeps the identity existing installs already have, and `start_url` and `scope` become `/app/`, so an installed copy opens the app. The landing page links the same manifest, so a browser checking for a manifest update finds it from `/`. Until a browser has applied the update, an installed copy still opens `/`. So the landing page sends a visitor straight to `/app/` when it is shown in the installed app's window (`display-mode: standalone`). That check is the one client script the landing page needs.
- **Canonical and preview URLs.** The canonical and Open Graph URLs in the app's `index.html` move to the landing page. The app's page gets the canonical URL `https://vista.coden.dev/app/`.
- **Unchanged.** The desktop updater's endpoint, the download routes, and `tauri.conf.json`'s `homepage`, which is the landing page.

### Deploying

The site deploys with the app, in the release's `Publish` job, since they are one Worker, so an article merged to `main` is published by the next release. Rejected for now: a deploy on merge that changes only the site. It would need the app's build pinned to the last release, so a merge never ships unreleased app code: a second deploy path for a wait nobody has found too long. A need to publish docs between releases reopens this choice.

### Tests

- **Worker.** `apps/web/src/worker.test.ts` covers the release and download routes unchanged, and the assets configuration serving `/`, `/app/`, `/docs/`, and the 404 page.
- **Browser suite.** The existing tests open `/app/` instead of `/workspace/example`. New tests cover: the landing page loads and its **Open Vista** link opens the app; a docs page and a changelog version page render, in each language the changelog has; an unknown path gets the 404 page with status 404; and the landing page in `display-mode: standalone` goes to `/app/`. For the language redirect: a browser asking for Portuguese or Spanish opening `/` and a docs page is sent to that page in its language with its query and fragment, and one asking for a language Vista doesn't ship stays on English; a saved language wins over the browser's; a `/pt-BR/` or `/es/` link never redirects; and picking English from a Portuguese page stays on English, with storage blocked too. Every new page is held to the content security policy by the shared fixture in `apps/web/tests/e2e/test.ts`.
- **Changelog.** The site shows each published version that `docs/changelog/index.md` lists, and no other.

### Documents this changes when built

The change that builds this updates [Architecture, Hosting decision](../architecture.md#hosting-decision), [CI](../ci.md) for the build and deploy, [Workspace](../workspace.md) for the new package, [Languages](languages.md) for the site's own saved language beside the app's, the web host's README, and this document's status.
