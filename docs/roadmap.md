---
status: DRAFT
last_updated: 2027-01-02
scope: Repo-wide direction for Vista, limited to work stated in the repository's docs and READMEs or set by the owner for a release.
---

# Roadmap

## Purpose

Durable direction for Vista: the current focus, what is planned, what is possible later, and what has been ruled out. Every entry below cites its source: a document in this repository, or the owner's direction for a release whose spec is not written yet. Nothing here is a commitment beyond that source. What Vista does today is in [Workspaces](specs/workspaces.md), not here.

## Current Focus

Release 0.0.5. This is what the release tracks today, not a closed list: work can be added to it before it ships. Source: the owner's direction for 0.0.5.

- **A finished landing page and docs.** `/` and `/docs/` move from a working first version to pages ready for anyone to use, in all three languages, tracked in [issue #136](https://github.com/gustavohrm/vista/issues/136).
- **A spreadsheet-grade CSV table.** The table view works as a spreadsheet does, with keyboard navigation, range selection, pasting from other tables, inserting, deleting, moving, sorting, and filtering rows and columns, alignment, widths, wrapping, a fill handle, undo, and much larger files, while the file stays plain CSV. Source: `docs/specs/csv-table.md`.
- **Graph view and backlinks.** The rail's **Graph** button, shown disabled with `Coming soon` today, opens a graph of the workspace, and a note shows the notes that link to it. Designed after the file foundations, since which files become nodes and links depends on them; the design is not written yet. Tracked in [issue #141](https://github.com/gustavohrm/vista/issues/141). Sources: `docs/specs/workspaces.md`, "Shell layout"; `README.md`.

- **Rich Markdown editing.** The rich text view edits a note as a block editor does, with an insert menu, a block handle, a format bar, callouts, toggles, math, highlighted code, pasted images, table controls, an outline, and typed properties, while the file stays plain Markdown. Source: `docs/specs/rich-markdown.md`.

## Planned

- **Adapting the interface to `@codenhub/styles`.** A pass that moves the app onto the shared styles package once it is stable, following the interface patterns the 0.0.5 polish pass recorded in `docs/guidelines/ui.md`. Source: the owner's direction for 0.0.5, [issue #139](https://github.com/gustavohrm/vista/issues/139).
- **Data export.** Source: `README.md`.
- **Moving files between workspace folders.** Moves work within one folder until the host contract gains a copy between folders. Source: `docs/specs/workspaces.md`, "Folder rules".
- **More file formats.** `.json`, `.yaml`, canvas representations, and embedded graph links, built on the file foundations that 0.0.5 lays. Source: `docs/specs/workspaces.md`, "Supported formats & view modes".
- **Mobile folder access (Android and iOS).** The Tauri host builds for both, but opening, remembering, and restoring folders is desktop-only until mobile folder access and platform permissions are designed and tested. Support is not claimed before validation on those platforms. Sources: `apps/native/README.md`, "Mobile preparation"; `docs/architecture.md`, "Platform scope".
- **App-store distribution and operating-system code signing for the native app.** Installers are signed for the updater, not by a code-signing certificate, and are not in any app store. Source: `apps/native/README.md`.

## Later / Possible

- **Workspace support in other desktop browsers.** The web host targets current desktop Chrome and Edge; other browsers get the `webkitdirectory` fallback. Source: `apps/web/README.md`, "Browser scope".
- **macOS builds.** macOS is not built or tested. Sources: `docs/architecture.md`, "Platform scope"; `docs/ci.md`, "Not covered yet".

## Not Planned

- **Byte-for-byte Markdown round-trip of an edited block.** The rich text view leaves the blocks nobody edited as they were, but writes an edited one in its own form, which can normalize formatting that doesn't change meaning. The project treats this as intentional normalization, not data loss, and asserts the accepted cases in `packages/app/src/components/editor/markdown-round-trip.test.ts`. Source: `docs/specs/workspaces.md`, "Known limitation".
- **Browser-private storage in place of user folders.** The web host operates on user-selected folders through the File System Access API rather than substituting browser-private storage. Source: `docs/architecture.md`, "Platform scope".
- **Equivalent workspace access in mobile browsers and browsers without folder APIs.** These are not promised equivalent access, because folder access depends on the File System Access API. Sources: `apps/web/README.md`; `docs/architecture.md` ("A shared web UI does not imply identical filesystem access across platforms").

## References

- `README.md`: what Vista does and its planned capabilities.
- `docs/architecture.md`: platform scope.
- `docs/specs/workspaces.md`: what is built, its known limitations, and the formats still to come.
- `apps/native/README.md`: mobile limits and distribution.
- `apps/web/README.md`: browser targets.
