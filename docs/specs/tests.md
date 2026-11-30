---
status: IMPLEMENTED
last_updated: 2026-11-17
scope: Test categories, where each lives, coverage expectations, and what no automated test reaches.
---

# Tests

This document defines how the project is tested: what kinds of tests exist, where they live, how they run, and what they are expected to cover. The conventions for writing an individual test are in the [coding guidelines](../guidelines/code.md#testing), and the runners, file names, configuration, and commands are in [stack tests](stack-tests.md).

## Principles

- **Test behavior, not implementation.** A test verifies what a caller can observe, not how the code produces it.
- **Fast and deterministic.** A flaky test is a bug. Time, randomness, and the network come from sources a test controls; a test that depends on real timing, the network, or a real window does not belong in the default suite.
- **Error paths count.** Failure cases are tested as carefully as the happy path, and inputs and edge cases early.
- **No permanent absence checks.** A test asserting only that a removed name, class, or token is gone, such as an assertion that some output does not contain `old-name`, verifies nothing about current behavior: it is indistinguishable from asserting the absence of a string that never existed. Such a check earns its place only while a rename or removal is in flight, as a guard against a forgotten reference; delete it once the change is verified, in the same pull request. A durable rule, such as "no compatibility aliases", is a lint rule or repository check, not a permanent unit test.

## Categories

| Category | Where                                | Runs                                          | Covers                                                                         |
| -------- | ------------------------------------ | --------------------------------------------- | ------------------------------------------------------------------------------ |
| Unit     | Next to the code it tests            | With the default suite, `pnpm test`           | One module, its boundaries replaced by fakes.                                  |
| Browser  | In the web host, apart from its code | Apart from the default suite, `pnpm test:e2e` | Full user journeys and rendering in real browsers. No visual regression tests. |

The default suite is what the gate's test step runs. Add a category only when the project has tests for it: an empty suite, or a script that passes without running anything, misleads more than a missing one. Vista has no integration tests and no Rust tests; the first of either adds its row here, its section below, and its runner to [stack tests](stack-tests.md).

Manual usage scenarios, such as running the dev server during development, are outside these categories.

### Unit tests

- A test file is named after the file it covers, as [stack tests](stack-tests.md#runners-and-file-names) gives.
- What to mock, and what to test against real temporary state instead, is owned by the [coding guidelines](../guidelines/code.md#testing).
- Do not import test utilities across distant packages, except from a package or subpath that exists to share them.

### Browser tests

- Browser suites are configured and run apart from the default suite, so the loop everyone runs constantly stays fast and needs no browser installed.
- A suite SHOULD cover every engine its users run, because catching what one engine does differently is what the suite is for. The suite runs Chromium only today, as [Not covered by automated tests](#not-covered-by-automated-tests) records.
- Visual regression tests are added for a component with an agreed visual design, not for an interface still changing. There are none: the startup test checks computed styles instead of comparing snapshots.

The web host's browser suite builds the frontend and serves it with local Wrangler, so it runs through the deployment runtime. It covers startup, styles, direct navigation, and reload, and the user journeys the [web host's README](../../apps/web/README.md#tests) lists. Every test fails on a content security policy violation, through the shared fixture in `tests/e2e/test.ts`; the startup test also fails on a JavaScript error. Chromium covers the desktop Chrome and Edge web target.

## Coverage

The coverage script writes a report, as [stack tests](stack-tests.md#coverage) describes. The suggested target is **80%**. It guides development and review; it is not a gate and never fails a build, because a coverage threshold that blocks merges gets satisfied with tests that execute lines without asserting anything.

## Not covered by automated tests

These areas have no automated test. They are verified by hand, or not verified at all, until a test for them exists.

- **Native app.** `apps/native` has no automated UI or end-to-end test. Folder picking, filesystem scope, restoring a workspace's folders after a restart, finding the folders a `.vista/workspace.json` lists, and Reveal in File Explorer on Windows and Linux are checked by running the app. Build it by hand when changing Tauri configuration or implementing native adapters.
- **Native executable.** CI builds the Windows and Linux installers on every change, but nothing runs them, and no Rust test exists.
- **Native and web folder adapters.** Neither `apps/native/src/workspace-adapter.ts` nor `apps/web/src/workspace-adapter.ts` has a Vitest suite.
- **File System Access in the browser.** The browser suite in `apps/web/tests/e2e/workspace-crud-fallback.spec.ts` forces the `webkitdirectory` fallback, because automation cannot drive the native folder picker. `apps/web/tests/e2e/search-journey.spec.ts` reaches the File System Access path by having `showDirectoryPicker` return a folder in the origin private file system, so reading and writing through real directory handles is covered there, but not the picker. The rest of that path, including permission prompts and reopening remembered folders, is checked by hand. That includes reopening a workspace of several folders, and whether one click can grant access to several of them, which [Reopening at startup](workspaces.md#reopening-at-startup) depends on.
- **Other browsers.** The browser suite runs Chromium only. Firefox and Safari are not covered.
- **Mobile.** Android and iOS are not supported, so nothing is tested there.
- **Packaging.** Installing, signing, and the packaged update are checked by hand, not by a test. The shared app's update check, install, and failure handling have unit tests in `packages/app/src/app.test.tsx`, against a fake updater. The release scripts in `scripts/` that check the changelog, write the manifest, and prune old releases have unit tests.
