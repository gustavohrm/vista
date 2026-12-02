# Vista

Vista is a multi-platform workspace for managing notes and personal data: a lightweight middle ground between Notion, Obsidian, and VS Code that operates directly on local folders.

A workspace is one or more local folders with a name, an icon, a colour, and a session that remembers its tabs. Vista shows the folders' files, edits Markdown in a rich-text editor or as raw text, edits CSV as a table or as raw text, edits plain text, and creates, renames, moves, and deletes files and folders. It searches the workspace's file contents and each note's title, headings, and tags, with a query language, sorting, and replace across files. It saves only when asked, and asks before overwriting a file that changed on disk since Vista read it, except for a change landing in the instant between that check and the write, as [Changes on disk](docs/specs/workspaces.md#changes-on-disk) records. It runs in the browser and as a desktop app for Windows and Linux, which updates itself. Desktop Chrome and Edge, and Windows, are the verified targets; the Android and iOS builds are prepared but have no folder access yet.

A graph view with backlinks and data export are planned, as the [roadmap](docs/roadmap.md) records.

## Repository

A pnpm workspace of one shared application package and the platform hosts that run it:

- `packages/app`: shared React product code and the platform capability contracts the hosts implement.
- `apps/web`: browser host, with folder access through browser APIs, a Vite build, and the Cloudflare Worker that serves it at `/app/`, the site, and the desktop releases.
- `apps/site`: the public site at `vista.coden.dev`, its landing page, download page, guides, and changelog in three languages, built by Astro.
- `apps/native`: Tauri host for desktop, Android, and iOS, with Rust in `apps/native/src-tauri`.
- `docs/`: architecture, guidelines, specifications, and repository references.

## Tooling

Every check is a root pnpm script run from the repository root, and `pnpm verify` runs the full gate: formatting, linting, type checking, tests, builds, and the Rust checks. The toolchain versions are declared in `.nvmrc`, `package.json`, and `rust-toolchain.toml`. [Tooling](docs/tooling.md) documents the scripts, the verification order, and the git hooks.

## Documentation

- [Contributing](CONTRIBUTING.md): setup, contributor workflow, validation, branches, commits, and pull requests.
- [Agent instructions](AGENTS.md): agent behavior, judgment, and context discipline.
- [Security](SECURITY.md): how to report a vulnerability and which surfaces matter most.
- [Repository documentation](docs/README.md): the map of architecture, guidelines, specifications, and repository references.
- Each app and package `README.md`: that workspace's responsibilities, commands, and boundaries.

## License

This project is licensed under the [Apache 2.0 License](LICENSE).
