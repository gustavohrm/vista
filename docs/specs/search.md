---
status: DRAFT
last_updated: 2026-11-28
scope: Workspace search, the view behind the left rail's Search button, which files it reads, how it matches, filters, and shows results, how replace across files writes them, and its limits.
---

# Workspace search

This document adds searching inside file contents across the open workspace, with filters by folder, file type, and date, regular expressions, and replace across files. Sections marked **Current behavior** are facts from the code. Sections marked **Direction** are proposals for the owner to approve or change; they are not implemented. [Open questions](#open-questions) lists the choices the direction leaves to the owner.

## Current behavior

- **The rail's Search button** is shown disabled with the tooltip `Coming soon`, as [Shell layout](workspaces.md#shell-layout) describes, so its place is already where users look for it. It has the plain magnifier, unlike Go to file and Find.
- **Finding a file by name** is the `Ctrl+P` picker's job, as [Go to file and line](workspaces.md#go-to-file-and-line) describes, and stays there: jumping to a known file has to be instant, and the two tasks rank results differently.
- **Finding inside one file** is the find bar's job, as [Find and replace](workspaces.md#find-and-replace) describes. Its query is `FindQuery` (`packages/app/src/domain/find.ts`): the text and the Match case, Whole word, and Regular expression toggles. `createFindPattern` turns it into a JavaScript `RegExp` with the `u` flag, and whole word counts letters and digits of any script.
- **What the host gives.** `readTree` lists every folder's entries, leaving out `.vista`, `.git`, `.svn`, `.hg`, `node_modules`, `.DS_Store`, and `Thumbs.db`. `stat` returns a file's size and modification time, `readFile` its bytes and the version they were read at, and `writeFile` with `expected` refuses to overwrite a file whose version changed, as [Platform capability contract](workspaces.md#platform-capability-contract) describes. Nothing else is needed: search is built on these, with no new host operation.
- **Opening a file** refuses one over **Largest file to open (MB)**, a binary one, and opens one that isn't UTF-8 read-only, as [Opening a file](workspaces.md#opening-a-file) describes. Decoding is the shared app's (`domain/text-codec.ts`).

## Direction

### Where it lives

Search is a place, like Explorer and Settings. The rail's **Search** button is enabled while a workspace is open, and choosing it shows the Search view in the explorer's column, with the rail's marked background sliding to it. **Explorer** goes back to the tree; the tree and the view keep their state while the other shows. Below `md`, the rail's buttons sit at the top of the explorer drawer, as they do today, and Search shows in the drawer.

Two commands mirror the button, in the **Edit** category beside Find and Replace:

- **Find in Files**, `Ctrl + Shift + F`, shows the view with focus in the search field and its text selected. With text selected in the editor, and the selection on one line, the field takes that text, as the find bar does.
- **Replace in Files**, `Ctrl + Shift + H`, does the same with the replace row open.

Neither key is kept by the browser, so both work in both hosts, and both can be changed in [Settings](shortcuts.md).

Showing results in a tab of the frame, as some editors do, was rejected: a tab is for a file, and the rail already reserves a place for search.

### The query

The view's top holds the search field, the same three toggles as the find bar with the same names and icons, and a chevron that shows the replace row. The toggles mean what they mean in the find bar, through `createFindPattern`, so a query finds the same text in the view as in the bar. They start off when the app starts and are kept while it runs, unlike the find bar's, which start off each time it opens: a workspace search is often refined over several tries, with the view coming and going between them. They are not remembered across restarts.

Searching starts 250 ms after the last key, and at once on Enter, so the list follows typing without a read of every file on every key. A new query cancels the search in progress. An invalid regular expression shows `Invalid regex` below the field, as the find bar says it, and searches nothing. A match must lie on one line: a line break is never part of a match, so `\n` in a regular expression finds nothing, which the hint below the field says once the regular expression toggle is on and the text holds `\n`. Matches that span lines would need a result list that shows several lines per match, and nobody has asked for it.

### Which files are searched

Every file whose format Vista opens, `.txt`, `.md`, `.markdown`, and `.csv`, in every folder of the workspace that can be reached, in the entries `readTree` lists. A file that would not open is not searched, so every result opens when chosen:

- A file over **Largest file to open (MB)** is skipped.
- A binary file, by the rule [Opening a file](workspaces.md#opening-a-file) uses, is skipped.
- A file that isn't UTF-8 is searched as it would open, decoded with replacement characters, and its results say **Read-only**.
- A folder that can't be reached, such as one that needs permission again on the web, is skipped.

The view's footer counts what was skipped, as in `2 files over the 10 MB limit and 1 folder that needs access weren't searched.`, so a missing result has a visible reason.

A file open in a tab with unsaved edits is searched in its buffer, not on disk, so the results match what the user sees.

Searching every text file, such as `.json` or `.log`, was weighed: a result there could not be opened, since Vista doesn't open those formats. It joins as each format does, as the [roadmap](../roadmap.md) records.

### Filters

A **Filters** button below the field shows three filters, and a dot on it marks that one is set, so a filter hidden from view is never forgotten:

- **Folder.** `All folders`, or one folder: a workspace folder or a folder inside one, chosen from a list that matches folder paths as the `Ctrl+P` picker matches files. The explorer's right-click menu on a folder offers **Find in Folder**, which shows the view with this filter set to that folder. A filter on several folders, or on paths written as globs, such as `docs/**/*.md`, was left out: one folder covers searching a project or a section of notes, and globs are a syntax most users of a notes app never learn.
- **File type.** Checkboxes for **Markdown**, **Text**, and **CSV**, all checked by default. A type joins the list when Vista opens it.
- **Modified.** `Any time`, `Today`, `Past 7 days`, `Past 30 days`, or `Past year`, by the file's modification time. A date range with a calendar was left out: the presets cover "something I wrote recently", and a range is a control to build and translate for a case nobody has asked for.

The filters are kept while the app runs and reset when the workspace changes, since a folder from one workspace means nothing in another. A file's date comes from `stat`, read only while the Modified filter is set, so a search without it reads each file once.

### Results

Results are grouped by file, in the explorer's order: the workspace's folders in their order, and paths within each as the tree sorts them. A predictable order was chosen over ranking by number of matches, since the user scans the list rather than taking the first result, as with the `Ctrl+P` picker.

- **A file's row** shows its name, its folder and path in a fainter colour, as `notes / drafts`, and its match count. It starts expanded, and its chevron collapses it. **Collapse All** at the view's top collapses every file.
- **A match's row** shows its line, trimmed to the match with about 40 characters before it and the rest of the line as fits, with the match marked in the find bar's highlight colour, and its line number in the fainter colour.
- **The summary** above the list says `214 results in 80 files`, or `No results`, and while files are still being read it says `Searching…` with the results found so far below it.
- **Choosing a match** opens its file in a tab, or switches to its tab, in the raw view with the match selected, as `Go to line` switches to the raw view, since only the raw view shows the file's text exactly. Opening the rendered view and finding the match there was rejected: a match across formatting, such as one ending in `**bold**`, is not found in the rendered views, so the result would sometimes open nowhere. The arrow keys move through the rows and Enter chooses one.
- **Dismissing.** A match's row and a file's row have an X, shown as the pointer rests on the row or the keyboard reaches it, that takes it out of the list, and out of a replace. `Delete` does the same for the highlighted row.

The list stops at 10,000 matches and says `Showing the first 10,000 results. Narrow the search to see the rest.`, so a one-letter query doesn't fill the view with rows it can't draw. Like the CSV table's limit, it is a constant, not a setting: it protects the window.

The results are what the files held when they were read. They do not change as files change on disk or in tabs; editing the query, a filter, or a toggle, or the **Refresh** button at the view's top, searches again. Results that update as files change were left out: they need a watch on every folder, which the host contract does not have, and a list that moves while being read loses the user's place.

### Replacing across files

The replace row holds the replacement and **Replace All**. While it shows, each match's row shows the match struck through with the replacement after it, so the change is seen before it is made. The replacement follows the find bar's: with the regular expression toggle on, `$1` and `$&` stand for the groups and the whole match.

Replace All asks first, through the app's confirmation: `Replace 214 matches in 80 files? The files are saved.` It then, for each file still in the list:

- **A file not open in a tab, or open without unsaved edits**, is read again and written with `writeFile` and its `expected` version. A file whose version differs from the one the search read was changed since, and is skipped, so a replace never writes over a change it didn't show. Its tab, when it has one, takes the new contents as any file changed on disk does, as [Changes on disk](workspaces.md#changes-on-disk) describes.
- **A file open with unsaved edits** is skipped, since writing it would either drop the user's edits or save them without being asked.
- **A read-only file** is skipped: it opens read-only because saving would replace its unreadable characters.

When it is done, a toast says `Replaced 214 matches in 80 files.`, and, when files were skipped, the view keeps them in the list with the reason on each row, such as `Changed since the search` or `Has unsaved changes`, so the user can deal with each and replace again. On the web, writing asks for write access as saving does, from the Replace All click. A folder opened in the web's fallback mode, where saving downloads a file, offers no Replace All: replacing in 80 files would download 80 files. The replace row says `Replacing in files isn't available for folders opened this way.` instead.

Replace All writes files without each one being saved by the user, which the [core philosophy](workspaces.md#core-philosophy)'s **Explicit saving** rules out today; see [Open questions](#open-questions), item 1. There is no undo across files: once written, a file is changed on disk, as after a save.

### Running it

Files are read through the adapter, at most 16 at once, the native host's limit for a scan. The matching runs in a Web Worker, which the search ends when a new query starts or the view closes. A regular expression such as `(a+)+$` can take minutes on one long line, and in the window's own thread it would stop every key and click until it finished; a worker can be stopped. This is Vista's first worker, so it adds the build's worker setup (Vite's `new Worker(new URL(…), { type: "module" })`), which needs no new dependency.

### Text

Every string in this document is written in all three [languages](languages.md) as it is added, and counts and dates follow the interface language, as the languages spec requires. The worker returns matches, never words, so it carries no text to translate.

### Tests

- **Files.** The formats, the size limit, binary and non-UTF-8 files, an unreachable folder, and a dirty buffer are searched or skipped as [Which files are searched](#which-files-are-searched) describes, and the footer counts the skipped ones.
- **Query.** Each toggle, an invalid regular expression, a match that would cross a line, and an accented whole word, against the same cases the find bar's tests use.
- **Filters.** Each filter alone and together, **Find in Folder** setting the folder, and the filters resetting when the workspace changes.
- **Results.** The order, the 10,000-match limit, dismissing a match and a file, and choosing a match opening the raw view with it selected.
- **Replace.** A replace writes every file left in the list, and skips one changed since the search, one with unsaved edits, and a read-only one, with each reason shown; `$1` in a regular-expression replace; no Replace All in fallback mode.
- **Running it.** A new query stops the search in progress, and a catastrophic regular expression leaves the window responding.

## Open questions

1. **Replace All saves files.** Replacing `colour` with `color` in 80 notes. (a) Write the files after one confirmation, skipping any with unsaved edits, as [Replacing across files](#replacing-across-files) proposes: one step, and the confirmation says the files are saved, but it is an exception to **Explicit saving**, recorded in the core philosophy, and it can't be undone. (b) Open every changed file in a tab with the replacement as unsaved edits, then **Save All**: keeps the rule whole and each tab can undo, but 80 tabs open at once. (c) Leave replace across files out of 0.0.4. Recommendation: (a), recorded as a named exception in the core philosophy, since the confirmation is the explicit act the rule asks for and (b) buries the workspace in tabs.
2. **Where a match opens.** (a) The raw view, with the match selected, as proposed: always exact, but a Markdown note opens as source. (b) The tab's own view, with the find bar opened on the query: reads as the note, but misses a match across formatting. Recommendation: (a), the same choice Go to line made.
3. **The worker.** It is new build setup for the one case of a slow regular expression. (a) Use it, as proposed. (b) Match in the window's thread in small batches: no worker, but a catastrophic regular expression still freezes the window until it ends, and nothing can stop it. Recommendation: (a).
4. **Filters for 0.0.4.** The owner named folder, file type, and date. With only three formats, the file type filter does little until more formats land. Recommendation: build all three as proposed, since the filter is small and the formats are planned.
