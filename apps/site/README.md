# @vista/site

The public site at `vista.coden.dev`: the landing page at `/` and the 404 page, built by [Astro](https://astro.build) as static HTML. The docs under `/docs/` come next. [The site spec](../../docs/specs/site.md) describes what each part holds and why.

It also owns the files served at the site's root that the app shares: the manifest, the icons, and the Open Graph image, in `public/`. The web app is in [`apps/web`](../web/README.md), which serves this package's output at the root and the app under `/app/`, from one Cloudflare Worker.

## Local development

Run commands from the repository root:

```sh
pnpm dev:site
pnpm --filter=@vista/site build
```

`dev:site` serves the site alone; its **Open Vista** and download links lead nowhere there. To see the site and the app together, as they are deployed, run `pnpm --filter=@vista/web preview:worker`.

The pages use no client JavaScript, except `public/standalone.js` on the landing page, which sends an installed web app's window to `/app/`. Every script is a file on the site's origin, because the content security policy in `apps/web/src/public/_headers` allows no inline script.

## Tests

`src/public-assets.test.ts` checks the brand files in `public/` against their sources in the root `assets/`. The pages are tested in the browser suite in `apps/web/tests/e2e/`, which serves the site and the app together.
