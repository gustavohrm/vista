---
status: APPROVED
last_updated: 2026-11-30
scope: The public site at vista.coden.dev, which holds a landing page at the root, the web app under /app, and the docs under /docs. Covers where each part lives, how the site and the app are built and deployed together, what happens to existing links and installed web apps, and the routes that stay where they are.
---

# The site

This document turns `vista.coden.dev` from the web app alone into one site in three parts: a landing page at `/`, the app at `/app/`, and articles, guides, and the full changelog at `/docs/`. It is approved and not built yet.

## Current behavior

- **One Worker serves everything.** `apps/web` is deployed as the Cloudflare Worker `vista` on the custom domain `vista.coden.dev`. It serves the built app from `apps/web/dist`, and any path without a file gets the app's `index.html` (`not_found_handling: "single-page-application"` in `apps/web/wrangler.json`). The Worker itself runs first only for `/releases/*` and `/download/*`, as [CI, Releases](../ci.md#releases) describes.
- **The app has no routes.** Nothing in `packages/app` reads or writes the URL's path. `/`, `/workspace/example`, and any other path open the same app in the same state. The open workspace, Settings' page, and the rest of the session are kept in browser storage, as [Workspaces](workspaces.md) describes, not in the address.
- **Browser storage belongs to the origin.** Remembered folder handles (IndexedDB) and settings (`localStorage`) belong to `https://vista.coden.dev`, whatever the path.
- **The installable web app** is described by `apps/web/src/public/manifest.webmanifest`, with `start_url: "/"`, `scope: "/"`, and no `id`, so browsers identify an installed copy by its start URL, `https://vista.coden.dev/`.
- **Other things that point at the domain:** the updater's endpoint `https://vista.coden.dev/releases/latest.json` in `apps/native/src-tauri/tauri.conf.json`, its `homepage`, the canonical and Open Graph URLs in `apps/web/src/index.html`, and the update setting's description in the three dictionaries.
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
- **Security headers.** `apps/web/src/public/_headers` and `SECURITY_HEADERS` keep applying to every path, the site's pages included. A site page that needs a looser content security policy is a decision for this spec, not a change to the headers in passing.
- **Languages.** The landing page, the docs, and the 404 page are in English, Brazilian Portuguese, and Spanish, as the app is, and each article is translated as it is written, as [Languages](languages.md) requires of interface text. Each language has its own path, `/` and `/docs/` in English and `/pt-BR/` and `/es/` before the others, so a link opens the same language for everyone and search engines can index each one. The changelog shows each version from its translated page, and the English page when there is none. Rejected: English only, with the changelog alone translated. It is cheaper per article, but it would leave the site behind the app, which the release is ordered to avoid.
- **Brand.** The site follows [the brand guidelines](../guidelines/brand.md) and uses the app's design tokens, so the landing page and the app look like one product.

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
- **Browser suite.** The existing tests open `/app/` instead of `/workspace/example`. New tests cover: the landing page loads and its **Open Vista** link opens the app; a docs page and a changelog version page render, in each language the changelog has; an unknown path gets the 404 page with status 404; and the landing page in `display-mode: standalone` goes to `/app/`. Every new page is held to the content security policy by the shared fixture in `apps/web/tests/e2e/test.ts`.
- **Changelog.** The site shows each published version that `docs/changelog/index.md` lists, and no other.

### Documents this changes when built

The change that builds this updates [Architecture, Hosting decision](../architecture.md#hosting-decision), [CI](../ci.md) for the build and deploy, [Workspace](../workspace.md) for the new package, the web host's README, and this document's status.
