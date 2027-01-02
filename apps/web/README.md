# @vista/web

Browser host and Cloudflare Workers deployment for the shared Vista app. Browser capability implementations belong in this host; shared UI consumes interfaces from `@vista/app`.

## Local development

Run commands from the repository root, with the toolchain the root README pins installed:

```sh
pnpm dev:web
pnpm build:web
pnpm --filter=@vista/web preview:worker
pnpm --filter=@vista/web deploy:check
```

Vite provides frontend development and hot reload. `preview:worker` builds the site and the app and runs both Workers locally. `deploy:check` builds and validates the deployment bundle without publishing it. Pass a different port to Wrangler directly if the default port is occupied:

```sh
pnpm --filter=@vista/web exec wrangler dev --local -c wrangler.json -c ../site/wrangler.json --port 8798 --inspector-port 9248
```

`build` builds the app alone into `dist/app/`, served at `/app/` (Vite's `base`), and copies `src/public/_headers` to the root of `dist/`. The site in [`apps/site`](../site/README.md) is a Worker of its own, `vista-site`, built and deployed apart, as [the site spec](../../docs/specs/site.md#deploying) describes. The dev server serves the app alone, at `/app/`, with the site's icons and manifest; `preview:worker` runs both Workers with `wrangler dev`, the app's configuration first. Route patterns don't apply locally, so every request reaches this Worker first, which hands the site's paths to the site's Worker through the service binding `SITE`. `pnpm --filter=@vista/web screenshots` retakes the site's screenshots of the app, against the same local Workers as the browser suite. The Worker's script (`src/worker.ts`) runs for the release routes [Deployment](#deployment) lists, the paths in `run_worker_first`, and for any address with no file: one under `/app/` gets the app's `index.html`, since the app has no routes, and any other goes to the site. Every other request goes straight to the static assets, so new server behavior also needs its paths added there. Introduce more server behavior only when a feature needs it.

## Tests

```sh
pnpm --filter=@vista/web exec playwright install chromium
pnpm --filter=@vista/web test:e2e
```

The browser suite in `tests/e2e/` builds the site and the app, starts both Workers in an isolated local Wrangler server on port 8799 with inspector port 9249, and tests the production output in Chromium. Those ports must be free. It covers startup and styles at `/app/` and after reload, an address under `/app/` with no file, the landing page, the download page, the docs and changelog, the 404 pages, the language redirect, the manifest, and sending an installed app's window from `/` to `/app/`, tabs, the path bar, the editor chrome, menus and Markdown images, the CSV table, the responsive layout, creating, renaming, and deleting files, and workspace search: its results' layout, opening a match at its line, and replacing across files. Automation cannot drive the native folder picker, so the suite opens its fixture folders through the `webkitdirectory` fallback, except the search journey, which needs a writable folder and gets one from the origin private file system in place of the picker. Every test fails on a content security policy violation, through the shared fixture in `tests/e2e/test.ts`; the startup test also fails on a JavaScript error.

## Deployment

The web app is the Cloudflare Worker `vista`, on the routes `vista.coden.dev/app`, `/app/*`, `/releases/*`, and `/download/*` in `wrangler.json`; the site's Worker answers every other path on the same hostname. A release deploys it: the release workflow, which [`docs/ci.md`](../../docs/ci.md#releases) describes, runs `pnpm deploy:web` with the `release` environment's Cloudflare secrets. A merge to `main` does not deploy it. `/download/` itself is the site's download page, which the Worker hands to the site's Worker; that Worker must exist before this one deploys, since the service binding names it.

The Worker also serves the desktop releases from the R2 bucket bound as `RELEASES`: `/releases/latest.json` for the updater, `/releases/<version>/<file>` for installers, and `/download/windows`, `/download/linux` (the AppImage), `/download/deb`, and `/download/rpm` as links to the current installer. These paths are listed in `run_worker_first`, because otherwise a request for them goes to the static assets first. Anything else under `/releases/` is a 404, never the app. Every response, from the Worker or the static app, carries the security headers the [security guidelines](../../docs/guidelines/security.md#web-host-responses) describe. The absolute URLs in the manifest and the download redirects use `PUBLIC_ORIGIN` from `vars` in `wrangler.json`, never the request's host. Locally, `wrangler dev --local` simulates the bucket, empty until objects are put into it with `wrangler r2 object put --local`. Copy `.dev.vars.example` to `.dev.vars` so those URLs point at the local server; it assumes Wrangler's default port, 8787, so when `wrangler dev` runs on another one, set `PUBLIC_ORIGIN` to match.

`pnpm deploy:web` builds fresh frontend assets before invoking Wrangler. Deployment targets the Worker name in `wrangler.json`, currently `vista`, in the authenticated Cloudflare account.

For a manual deployment, authenticate with `pnpm --filter=@vista/web exec wrangler login` before running the deploy command. Confirm any existing Cloudflare Git integration before configuring another publisher.

Never put API tokens into source files or `VITE_*` environment variables. Keep local Worker secrets in ignored `.dev.vars` files and browser development configuration in ignored `.env` files. Client environment variables are public once bundled.

## Browser scope

Workspace support targets current desktop Chrome and Edge with File System Access APIs. Folder selection follows a user gesture in a secure context and is permission-aware. The workspace adapter (`src/workspace-adapter.ts`) detects whether the API is available, falls back to a `webkitdirectory` input where it is not, and reports cancellation, denied permission, and folders that are gone, as [Workspaces](../../docs/specs/workspaces.md#platform-specific-implementations) describes. Mobile browsers and browsers without folder APIs are not promised equivalent workspace access.
