---
status: DRAFT
last_updated: 2026-12-07
scope: Repo-wide direction for Vista, limited to work stated in the repository's docs and READMEs or set by the owner for a release.
---

# Roadmap

## Purpose

Durable direction for Vista: the current focus, what is planned, what is possible later, and what has been ruled out. Every entry below cites its source: a document in this repository, or the owner's direction for a release whose spec is not written yet. Nothing here is a commitment beyond that source. What Vista does today is in [Workspaces](specs/workspaces.md), not here.

## Current Focus

Release 0.0.5. This is what the release tracks today, not a closed list: work can be added to it before it ships. Source: the owner's direction for 0.0.5.

- **A finished landing page and docs.** `/` and `/docs/` move from a working first version to pages ready for anyone to use, in all three languages, tracked in [issue #136](https://github.com/gustavohrm/vista/issues/136).
- **File foundations.** One design for which files Vista reads and how each is shown, edited, and searched, and for which file and editor settings exist and where each applies: the whole app, one workspace, or a settings profile. The foundations the design needs are built in 0.0.5, such as settings for each workspace; a viewer for every format is not. The design is in `docs/specs/workspaces.md`, "Settings for each workspace" and "Supported formats & view modes"; not built yet. Tracked in [issue #140](https://github.com/gustavohrm/vista/issues/140). Sources: `docs/specs/workspaces.md`, "Supported formats & view modes" and "Editor settings".
- **Editing front matter in rich text.** A Markdown note's front matter properties, shown read-only above the text today, are edited in place without switching to the raw view: a value type per field, adding, renaming, and removing keys, and writing the block back without reformatting the fields left untouched. Designed with the file foundations, since how each format is edited belongs to them, in `docs/specs/workspaces.md`, "Front matter"; not built yet. Tracked in [issue #122](https://github.com/gustavohrm/vista/issues/122). Source: the owner's direction for 0.0.5.

## Planned

- **Graph view and backlinks.** The rail's **Graph** button, shown disabled with `Coming soon` today, opens a graph of the workspace, and a note shows the notes that link to it. Moved out of release 0.0.5 by the owner, since its design is not written yet and needs the file foundations built first, as which files become nodes and links depends on them. Tracked in [issue #141](https://github.com/gustavohrm/vista/issues/141). Sources: `docs/specs/workspaces.md`, "Shell layout"; `README.md`.
- **Adapting the interface to `@codenhub/styles`.** A pass that moves the app onto the shared styles package once it is stable, following the interface patterns the 0.0.5 polish pass recorded in `docs/guidelines/ui.md`. Source: the owner's direction for 0.0.5, [issue #139](https://github.com/gustavohrm/vista/issues/139).
- **Data export.** Source: `README.md`.
- **Moving files between workspace folders.** Moves work within one folder until the host contract gains a copy between folders. Source: `docs/specs/workspaces.md`, "Folder rules".
- **More file formats.** `.json`, `.yaml`, canvas representations, and embedded graph links, built on the file foundations in the current focus. Source: `docs/specs/workspaces.md`, "Supported formats & view modes".
- **Mobile folder access (Android and iOS).** The Tauri host builds for both, but opening, remembering, and restoring folders is desktop-only until mobile folder access and platform permissions are designed and tested. Support is not claimed before validation on those platforms. Sources: `apps/native/README.md`, "Mobile preparation"; `docs/architecture.md`, "Platform scope".
- **App-store distribution and operating-system code signing for the native app.** Installers are signed for the updater, not by a code-signing certificate, and are not in any app store. Source: `apps/native/README.md`.

## Later / Possible

- **Workspace support in other desktop browsers.** The web host targets current desktop Chrome and Edge; other browsers get the `webkitdirectory` fallback. Source: `apps/web/README.md`, "Browser scope".
- **macOS builds.** macOS is not built or tested. Sources: `docs/architecture.md`, "Platform scope"; `docs/ci.md`, "Not covered yet".

## Not Planned

- **Byte-for-byte Markdown round-trip.** No WYSIWYG editor guarantees it. Re-serializing untouched content can normalize list markers, such as `-` and `+` becoming `*`. The project treats this as intentional normalization, not data loss, and asserts the accepted cases in `packages/app/src/components/editor/markdown-round-trip.test.ts`. Source: `docs/specs/workspaces.md`, "Known limitation".
- **Browser-private storage in place of user folders.** The web host operates on user-selected folders through the File System Access API rather than substituting browser-private storage. Source: `docs/architecture.md`, "Platform scope".
- **Equivalent workspace access in mobile browsers and browsers without folder APIs.** These are not promised equivalent access, because folder access depends on the File System Access API. Sources: `apps/web/README.md`; `docs/architecture.md` ("A shared web UI does not imply identical filesystem access across platforms").

## References

- `README.md`: what Vista does and its planned capabilities.
- `docs/architecture.md`: platform scope.
- `docs/specs/workspaces.md`: what is built, its known limitations, and the formats still to come.
- `apps/native/README.md`: mobile limits and distribution.
- `apps/web/README.md`: browser targets.
