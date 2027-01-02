---
status: IMPLEMENTED
last_updated: 2027-01-02
scope: Setup, how the root scripts are implemented, the TypeScript and Vitest configuration, the order of `pnpm verify`, narrowing a run, adding a package, and generated and ignored output.
---

# Tooling

[Workspace](workspace.md) names the root scripts and what each one guarantees. This document is how Vista implements them.

Every check is a root `package.json` script, run from the repository root. Package scripts are reached with `pnpm --filter=<package>` rather than by changing directory. CI runs the same scripts, and [CI](ci.md) describes how.

There is no task runner. Vista is one application split across a few packages, and a set of scripts chained with `&&` is easier to read and reproduce than a tool that would have to be learned, versioned, and trusted first.

## Setup

[Contributing](../CONTRIBUTING.md#setup) lists what to install and the commands to run. `pnpm install` runs the root `prepare` script, which points git at `.githooks/` through `core.hooksPath`, as [Workspace](workspace.md#git-hooks) describes. If lifecycle scripts were disabled during the install, run `git config core.hooksPath .githooks`.

pnpm is installed apart from Node, with the standalone script in [pnpm's installation guide](https://pnpm.io/installation): a pnpm installed through `npm` belongs to the Node version it was installed under, and `nvm install` switching versions takes it off the `PATH`. Any pnpm 10 or later switches itself to the version the `packageManager` field in `package.json` pins before it runs, unless its `manage-package-manager-versions` setting has been turned off; with it off, install the pinned version itself. Node does not bring pnpm with it: Node 25 and later do not ship Corepack.

nvm for Windows does not read `.nvmrc`, and `nvm install` and `nvm use` without a version fail, so name it; in PowerShell, `nvm install (Get-Content .nvmrc)`, then `nvm use (Get-Content .nvmrc)`. Checked with nvm for Windows 1.2.2, and in the source of 2.0.1, whose `install` requires the version.

## Scripts

| Script                 | Runs                                                                                              |
| ---------------------- | ------------------------------------------------------------------------------------------------- |
| `pnpm format:check`    | `oxfmt --check`, then `prettier --check` over `**/*.md`.                                          |
| `pnpm format:fix`      | The same two formatters, rewriting files, then `cargo fmt` for Rust.                              |
| `pnpm lint:check`      | `oxlint --deny-warnings`.                                                                         |
| `pnpm lint:fix`        | `oxlint --fix`.                                                                                   |
| `pnpm typecheck`       | `tsc -b` over the solution in `tsconfig.json`: the root files and every referenced package.       |
| `pnpm versions:check`  | `node scripts/check-versions.mjs`: every manifest carries the root `package.json` version.        |
| `pnpm changelog:check` | `node scripts/changelog.mjs check`: the version in `package.json` has a complete changelog entry. |
| `pnpm test`            | `vitest run`: every package's and app's Vitest project, in one run.                               |
| `pnpm test:watch`      | `vitest`, in watch mode.                                                                          |
| `pnpm test:coverage`   | `vitest run --coverage`, with a V8 coverage report in `coverage/`.                                |
| `pnpm test:e2e`        | `playwright test` in `@vista/web`.                                                                |
| `pnpm build`           | `build:site` (`astro build`), then `build:web` and `build:native`, each `vite build` in its host. |
| `pnpm deploy:web`      | `build:web`, then `wrangler deploy`, in `@vista/web`.                                             |
| `pnpm verify`          | `verify:web`, then `verify:rust`, in the order [below](#verification).                            |
| `pnpm labels`          | `node scripts/sync-labels.mjs`, which needs an authenticated `gh`.                                |
| `pnpm prepare`         | `git config core.hooksPath .githooks`, reporting rather than failing when git cannot.             |

`lint:check` and `lint:fix` accept a root-relative path, such as `pnpm lint:fix packages/app/src`, to narrow oxlint to it.

The Rust scripts live in `apps/native/package.json`: `format:rust:check`, `format:rust:fix`, and `lint:rust:check`. `verify:rust` and `format:fix` reach them with `pnpm --filter=@vista/native`. Each passes `--manifest-path src-tauri/Cargo.toml`, so nothing needs to run from inside `apps/native/src-tauri`. They also pass `--locked` where cargo resolves dependencies, the Rust counterpart to `pnpm install --frozen-lockfile`: a `Cargo.lock` that disagrees with `Cargo.toml` fails rather than being rewritten.

## TypeScript and Vitest

| File                      | Configures                                                                                                                                                                                                                                                                                                                                                                                            |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tsconfig.base.json`      | The compiler settings every project shares: strict, `noUncheckedIndexedAccess`, `verbatimModuleSyntax`, bundler resolution, and type-checking only (`noEmit`).                                                                                                                                                                                                                                        |
| `tsconfig.json`           | The solution `tsc -b` builds. It lists projects and holds no files.                                                                                                                                                                                                                                                                                                                                   |
| `tsconfig.root.json`      | The project for code outside the packages: root config files such as `vitest.config.ts`, and `scripts/`, plus `packages/app/src/domain/changelog.ts`, which `scripts/changelog.mjs` imports, so that file is checked by both projects' rules. Node.js runs these directly, so it checks them by Node's rules: Node.js types, NodeNext resolution, and relative imports with the file's own extension. |
| `<package>/tsconfig.json` | One project per package and app. It extends `tsconfig.base.json` and adds the DOM `lib`, `jsx`, and, in the hosts, the `vite/client` types.                                                                                                                                                                                                                                                           |
| `vitest.config.ts`        | The Vitest projects: the root project for tests in `scripts/`, and every package and app with a `vitest.config.ts`, which names its project. Coverage is configured here, for every project at once.                                                                                                                                                                                                  |

The hosts import `@vista/app` as source, so `tsc -b` checks its files in each project that reaches them, not only in `packages/app`. The cost is repeated work, and an error in shared code is reported once per project.

## Verification

`pnpm verify` is the gate a change passes before delivery. It runs `verify:web` and then `verify:rust`, and each stops at its first failure.

`verify:web`:

1. `versions:check`: every `package.json` file and `Cargo.toml` carry one version, and `tauri.conf.json` reads it from `apps/native/package.json` rather than repeating it. A release bumps them together.
1. `changelog:check`: `docs/changelog/` has a complete entry for that version, listed first in its index, as [the changelog spec](specs/changelog.md) defines. The pull request that raises the version writes it.
1. `format:check`: oxfmt over code, CSS, HTML, JSON, and YAML, then Prettier over Markdown.
1. `lint:check`: oxlint with `--deny-warnings`.
1. `typecheck`: `tsc -b` over the solution.
1. `test`: Vitest, over every project.
1. `build:site`: the site's production build, where a broken page or a missing translation shows up. It reads the working tree, with `VISTA_SITE_DOCS=working-tree`, as [below](#the-sites-docs) describes.
1. `build:web`: the web host's production bundle, where a missing import or a broken virtual module shows up.
1. `build:native`: the native host's frontend bundle, which the Tauri build packages.

`verify:rust`:

1. `format:rust:check`: rustfmt, without writing.
2. `lint:rust:check`: clippy over every target, with warnings denied.

The order is by cost. Within the web half, the checks that report in seconds run first, and each bundle runs after the tests that would catch the same mistake sooner. The workspace packages are consumed as source, not built output, so type checking and tests need no build first. The web half runs before the Rust half because it reports in seconds, while the Rust half may compile for minutes.

`verify` does not run `test:e2e`, `build:desktop`, `build:android`, or `build:ios`. The end-to-end tests need a browser and a local Worker, and the native installers need a platform toolchain. CI runs the end-to-end tests and builds the Windows and Linux installers on every pull request.

## The site's docs

A build of the site, `astro build` in `apps/site`, reads the feature docs and the changelog from the released tag, the tag of the version `https://vista.coden.dev/releases/latest.json` serves, as [the site spec](specs/site.md#the-docs-sources) requires. It fetches that file, fetches the tag from `origin` when the clone lacks it, with `--depth=1` in a shallow clone, and fails when either can't be read. `astro dev` reads the working tree.

`VISTA_SITE_DOCS=working-tree` makes a build read the working tree instead, for builds that test the site rather than publish it: `pnpm verify` sets it on `build:site`, the `Web` CI job on its site build step, and the Playwright configuration on the build its browser tests serve, so none of them needs the network or a released tag, and the browser tests check the pages the change holds. A deploy never sets it, except the trial deploy on a test host in [CI, Moving to two Workers](ci.md#moving-to-two-workers), before any release has the feature docs. Any other value fails the build.

`verify:web` sets the variable in the script itself, which works on Windows because `pnpm-workspace.yaml` sets `shellEmulator: true`: pnpm runs every script in its own shell rather than `cmd.exe`.

## Narrowing a run

Vitest names each project in its own `vitest.config.ts`, so one package runs on its own, and a path runs one file. `tsc -b` takes one project's directory. pnpm's `--filter` runs any script of one package:

```sh
pnpm test --project app
pnpm test packages/app/src/domain/path-validation.test.ts
pnpm test:watch --project app
pnpm exec tsc -b packages/app
pnpm --filter=@vista/web test:e2e tests/e2e/startup.spec.ts
```

oxlint and oxfmt take paths: `pnpm lint:check packages/app/src` and `pnpm exec oxfmt --check packages/app`.

## Adding a package

1. Create it under `packages/` (shared code) or `apps/` (a host that is deployed or run), with a `package.json` named `@vista/<directory>`, `"private": true`, `"type": "module"`, and its dependencies as `catalog:` or `workspace:*`. A new third-party version goes in the catalog.
2. Give it a `tsconfig.json` that extends `../../tsconfig.base.json`, sets `tsBuildInfoFile` to `./node_modules/.cache/tsconfig.tsbuildinfo`, adds the `lib`, `jsx`, and `types` its runtime needs, and includes its `src/`, tests, and config files. Add its path to `references` in the root `tsconfig.json`.
3. If it has unit tests, give it a `vitest.config.ts` that names its project (`test: { name: "<directory>" }`). The root configuration picks it up through its glob.
4. Give it `format:check`, `format:fix`, `lint:check`, and `lint:fix` scripts as the other packages have, and a `build` script if it produces output, which a root `build:*` script then reaches.
5. List it in [Architecture](architecture.md) and in the README's repository list.

## Generated and ignored output

These paths are produced by the tools and ignored by git. None is edited by hand.

| Path                                     | Produced by                                                |
| ---------------------------------------- | ---------------------------------------------------------- |
| `dist/`                                  | `build:site`, `build:web`, and `build:native`, the bundles |
| `apps/site/.astro/`                      | Astro, its generated types                                 |
| `target/`, `**/target/`                  | cargo, for the Rust crate in `apps/native/src-tauri`       |
| `apps/native/src-tauri/gen/`             | The Tauri build, including its generated schemas           |
| `.wrangler/`                             | Wrangler, for local Worker state and `wrangler dev`        |
| `coverage/`, `**/coverage/`              | `test:coverage`                                            |
| `test-results/`, `playwright-report/`    | `test:e2e`                                                 |
| `*.tsbuildinfo`                          | `tsc` incremental builds                                   |
| `*.local`, `.env`, `.env.*`, `.dev.vars` | Local configuration and credentials, never committed       |

The formatters and linters skip the build output and generated paths through their own ignore lists, so generated files are never reformatted or reported. `.prettierignore` carries the same set for Markdown, and oxfmt reads it as well.
