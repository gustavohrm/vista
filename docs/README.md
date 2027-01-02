---
status: IMPLEMENTED
last_updated: 2027-01-02
scope: Index of the project documentation.
---

# Documentation

`docs/` holds durable project knowledge. [Contributing](../CONTRIBUTING.md) contains the contributor workflow; [agent instructions](../AGENTS.md) contain agent behavior guidance. [Documentation guidelines](guidelines/documentation.md) define how these documents are written, what their status means, and how they change.

Every document in `docs/` is listed here. Adding, moving, or deleting one updates this index in the same change. The changelog is listed by its index: each version page is linked from there, as [the changelog spec](specs/changelog.md) defines.

## Overview

| Document                        | Contains                                                                            |
| ------------------------------- | ----------------------------------------------------------------------------------- |
| [Architecture](architecture.md) | Shared app code versus platform hosts, platform adapters, and the hosting decision. |
| [Roadmap](roadmap.md)           | Current focus, planned, possible, and ruled-out work, each cited to its source.     |
| [Changelog](changelog/index.md) | What each released version changed, newest first.                                   |

## Repository references

| Document                  | Contains                                                                                                                                           |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Workspace](workspace.md) | The root scripts and what each guarantees, the shared tool configurations, the pinned toolchain, installs, dependency versions, and the git hooks. |
| [Tooling](tooling.md)     | Setup, how the scripts are implemented, the order of `pnpm verify`, narrowing a run, adding a package, and generated output.                       |
| [CI](ci.md)               | Pinned toolchain, the `Web`, `Rust`, and desktop jobs, action pinning, dependency updates, and branch protection.                                  |
| [Assets](assets.md)       | The logo, icon, favicon, and brand font files under `assets/`, how to choose one, and how the app icons are regenerated.                           |

## Guidelines

| Document                                     | Contains                                                                                                                                                    |
| -------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Code](guidelines/code.md)                   | Naming, design, fixing dependencies upstream, errors, inputs and state, testing practices, and documentation in code.                                       |
| [Stack](guidelines/stack.md)                 | TypeScript, React, and Rust conventions, TSDoc, and the tools that check them.                                                                              |
| [Security](guidelines/security.md)           | Secrets, untrusted input, folder access and host permissions, what stays out of logs, and reviewing a change.                                               |
| [Documentation](guidelines/documentation.md) | Required header, status and authority, recording decisions, exceptions, document roles, layout, and writing.                                                |
| [Brand](guidelines/brand.md)                 | The name, brand idea, logo, colours, and typefaces, and why each was chosen.                                                                                |
| [Interface patterns](guidelines/ui.md)       | Spacing, control heights, corners, text sizes and line heights, colour roles, focus, disabled controls, icon buttons, and shortcuts in the app's interface. |

## Specifications

| Document                                        | Contains                                                                                                                                                                         |
| ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Workspaces](specs/workspaces.md)               | Workspaces of one or more folders, the shell layout, view modes, platform capabilities, and file management.                                                                     |
| [CSV table](specs/csv-table.md)                 | The CSV table's grid, keys, selection, cell bar, pasting, rows and columns, sorting, filtering, alignment, widths, undo, and what the device keeps about a table.                |
| [Tests](specs/tests.md)                         | Test categories, where each lives, coverage, and what no automated test reaches.                                                                                                 |
| [Stack tests](specs/stack-tests.md)             | The runners, file names, configuration, scripts, and commands for Vitest, Playwright, and cargo.                                                                                 |
| [Errors](specs/errors.md)                       | The failure kinds, how the adapters classify failures, how the app words them, and what is logged.                                                                               |
| [Appearance](specs/appearance.md)               | The theme, scheme, contrast, and motion preferences, how each is chosen, stored, and applied, and what each theme provides.                                                      |
| [Languages](specs/languages.md)                 | The interface languages, how one is chosen, stored, and applied, what is and is not translated, including changelog entries, and how translations are reviewed.                  |
| [Changelog](specs/changelog.md)                 | The changelog pages, the check that holds a release to them, and where the app and GitHub show them.                                                                             |
| [Keyboard shortcuts](specs/shortcuts.md)        | Customizable shortcuts: which commands take keys, several per command, how a key is added, refused, and removed, and how choices are stored.                                     |
| [The site](specs/site.md)                       | The public site: the landing page, the app under `/app`, the docs under `/docs`, the routes that stay, existing links and installed web apps, and how it is built and deployed.  |
| [Rich Markdown editing](specs/rich-markdown.md) | The rich text view's blocks, menus, links, images, tables, pasting, outline, and typed properties, and how each is written to the file.                                          |
| [Workspace search](specs/search.md)             | Searching across the workspace: the readers that make each format searchable, the index, the query language and filters, results, sorting, replace across files, and the stages. |
| [Graph view and backlinks](specs/graph.md)      | Links between notes: which count, how a name is resolved, the link index, backlinks, and the graph view.                                                                         |
