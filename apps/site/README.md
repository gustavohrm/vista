# @vista/site

The public site at `vista.coden.dev`, built by [Astro](https://astro.build) as static HTML: the landing page at `/`, the download page at `/download/`, the guides, the feature docs, and the changelog under `/docs/`, and the 404 pages, in English at the root and in Brazilian Portuguese and Spanish under `/pt-BR/` and `/es/`. [The site spec](../../docs/specs/site.md) describes what each part holds and why.

It also owns the files served at the site's root that the app shares: the manifest, the icons, and the Open Graph image, in `public/`. The site is the Cloudflare Worker `vista-site` (`wrangler.json`), which serves this package's output and nothing else, with the nearest 404 page for a missing address. The web app is in [`apps/web`](../web/README.md), a Worker of its own on the same hostname under `/app/`. A push to `main` deploys the site through Cloudflare Workers Builds, as [CI](../../docs/ci.md#the-sites-deploys) describes; `pnpm --filter=@vista/site deploy:check` builds it and validates the upload without publishing.

## Local development

Run commands from the repository root:

```sh
pnpm dev:site
pnpm --filter=@vista/site build
```

`pnpm --filter=@vista/site build` reads the feature docs and the changelog from the released tag, the tag of the version `https://vista.coden.dev/releases/latest.json` serves, so it needs the network and fails when it can't read them; `dev:site` reads the working tree. Set `VISTA_SITE_DOCS=working-tree` for a build that reads the working tree, as `pnpm verify` and the browser tests do. [Tooling](../../docs/tooling.md#the-sites-docs) describes both.

`dev:site` serves the site alone; its **Open Vista** and download links lead nowhere there. To see the site and the app together, as they are deployed, run `pnpm --filter=@vista/web preview:worker`, which runs both Workers.

The pages use no client JavaScript, except `public/standalone.js` on the landing page, which sends an installed web app's window to `/app/`, and `/site-locale.js`, which sends a first visit to the reader's language and saves the language of each page read.

## Structure

- `src/pages/[...locale]/`: every page, once per language; `src/pages/[locale]/404.astro` holds the translated 404 pages.
- `src/i18n/`: the site's text, one file per language.
- `src/content/guides/{locale}/`: the guides, the site's own pages across features, in Markdown, with the same file name in every language.
- The feature docs live next to their code, in `packages/app/docs/`, and in a `docs/` folder of `apps/native` or `apps/web` once one has a feature of its own, English at the folder's root and each translation under `pt-BR/` and `es/`; `src/lib/docs.ts` gathers them with the guides, and `src/build/released-docs.ts` checks the released tag's out for a build. The changelog comes from `docs/changelog/`, through `src/lib/changelog.ts`.
- `src/assets/screenshots/{locale}/`: the app's screenshots, taken by `pnpm --filter=@vista/web screenshots` from the demo folder in `src/lib/demo.ts`. Retake them after changing that folder or what they show. Every script is a file on the site's origin, because the content security policy in `public/_headers` allows no inline script.

## Tests

`src/public-assets.test.ts` checks the brand files in `public/` against their sources in the root `assets/`. The pages are tested in the browser suite in `apps/web/tests/e2e/`, which runs both Workers together. `apps/web/src/worker.test.ts` holds `public/_headers` to the app's security headers and checks this Worker's configuration.
