---
status: IMPLEMENTED
last_updated: 2027-01-02
scope: Workspace search, the view behind the left rail's Search button, the readers that make each format searchable, the in-memory index, the query language and its filters, the results and how they are sorted, opened, and shown in the explorer, replace across files, the limits, and the stages it ships in.
---

# Workspace search

This document adds searching across the open workspace: inside file contents and inside what a format stores about a file, such as a Markdown note's title and tags, in one or several folders, with results that can be sorted, opened together, and browsed in the explorer. It is designed so that each format Vista opens later, such as JSON, PDF, or images, becomes searchable by adding to it, not by changing it. Sections marked **Current behavior** are facts from the code. Sections marked **Direction** are the design: its first stage, for 0.0.4, is built, as [Stages](#stages) describes, and the later stages listed there are not.

## Current behavior

- **The Search view** is built: the rail's Search button, which has the plain magnifier, unlike Go to file and Find, and **Find in Files** (`Ctrl+Shift+F`) show it in the explorer's column with the header's buttons, the field, its three toggles, the hints, the summary with Sort, the results grouped by file as a list or a tree, and the footer, as [The Search view](#the-search-view) and [Results](#results) describe. The field keeps to one line. The floating **Filters** panel, with the count of the filters it sets on its button, and the explorer's **Find in Folder** are built, as [Filters](#filters) describes; the panel's **Modified** and **Created** take a date as `>2026-01-15`, changed after that day, and its **Size** is a bound, Larger than or Smaller than, with a number and KB, MB, or GB. A value the panel has no control for, such as `modified:2026-03`, shows as typed in its list. The tree layout is built, as [List or tree](#list-or-tree) describes. The line on what is searched while the field is empty, the example queries behind the title's **?**, and the cuts that keep a match, a file's name, and its nearest folder in view, are built. Dismissing a match or a file with its row's X or `Delete` is built, as [Results](#results) describes; the summary counts what is left, the row after it takes the highlight, and what was dismissed stays dismissed while the results are searched again in place, until the query changes. Selecting and opening several results is built: Ctrl+click adds or removes a row, starting from the highlighted one, and Shift+click selects the rows from the last one clicked; neither opens a file, and an arrow key clears the selection. Enter opens each selected file once, in the order the list or tree shows it and in its default view, and a single selected match opens at the match, as choosing it does. The replace row and **Replace in Files** (`Ctrl+Shift+H`) are built, as [Replacing across files](#replacing-across-files) describes: the chevron at the field's start shows the row, a match the row would change shows struck through with what it becomes, and Replace All asks, writes each file only while it is the version the search read, within the window [Changes on disk](workspaces.md#changes-on-disk) describes, and leaves a skipped or failed file in the results with its reason on the row. A read-only file's row already says Read-only, so it takes no second reason, and when nothing was replaced the toast says `Nothing was replaced. Each file in the results says why.` A workspace with any folder opened in the fallback mode offers no Replace All.
- **Finding a file by name** is the `Ctrl+P` picker's job, as [Go to file and line](workspaces.md#go-to-file-and-line) describes, and stays there: jumping to a known file has to be instant, and the two tasks rank results differently.
- **Finding inside one file** is the find bar's job, as [Find and replace](workspaces.md#find-and-replace) describes. `createFindPattern` (`packages/app/src/domain/find.ts`) builds its pattern, and whole word counts letters and digits of any script.
- **Formats** are described in one registry, `packages/app/src/domain/formats.ts`, which says which views each format offers and names its reader.
- **What the host gives.** `readTree` lists every folder's entries, leaving out `.vista`, `.git`, `.svn`, `.hg`, `node_modules`, `.DS_Store`, and `Thumbs.db`. `stat` returns a file's size and modification time, `readFile` its bytes and the version they were read at, and `writeFile` with `expected` refuses to overwrite a file whose version changed, as [Platform capability contract](workspaces.md#platform-capability-contract) describes. No host reports changes as they happen. The browser knows no creation date; the desktop can read one on Windows and macOS, and on Linux only on some file systems. Since the desktop saves by renaming a new file over the old one, a save made in Vista resets that date on macOS and Linux, so there `created:` sees a note Vista saved as created at its last save.
- **Opening a file** refuses one over **Largest file to open (MB)**, a binary one, and opens one that isn't UTF-8 read-only, as [Opening a file](workspaces.md#opening-a-file) describes.

## Direction

### The parts

Search has five parts, each with one job, so a later format or a later kind of index changes one part and not the others:

1. **Readers** turn a file into fields, one reader per format.
2. **The index** holds every file's fields, size, and dates in memory and answers queries.
3. **The query** is what the user types, parsed into words, phrases, and filters.
4. **Results** are the files that match, with their matches and a relevance score, sorted as the user chooses.
5. **Opening a match** is each format's own: a text file opens at a line, a later PDF at a page.

Searching the files on disk at each query, without an index, was rejected: a workspace of 5,000 notes would be read in full at every query, which takes seconds and longer in the browser, and a later PDF's text would be extracted again each time. Keeping the index between runs was left for later, as [Stages](#stages) describes: it would keep copies of the notes' text outside the user's folders, a privacy property to decide once a measured need exists.

### Readers

A reader takes a file's bytes and path and returns its fields. Each field has a name, its text, where its text starts in the file, and whether replace can change it. Each reader is named in its format's entry in the [format registry](workspaces.md#supported-formats--view-modes), beside its viewer, so adding a format adds its viewer and its reader together:

```ts
type SearchLocation = { kind: "text"; line: number; column: number } | { kind: "page"; page: number } | { kind: "time"; seconds: number } | { kind: "key"; path: readonly string[] };

interface SearchField {
  name: string; // "name", "path", "content", "title", "tag", or a format's own, such as "camera"
  text: string;
  start: SearchLocation | null; // where the text begins in the file; null for name and path
  isReplaceable: boolean;
}
```

A match's location is its field's `start` moved by the match's offset in the field's text: for a `text` start, each line break before the match adds a line and starts the column again at 1, and otherwise the offset adds to the column. Two identical headings each have their own start, so a match in either opens at its own line. A field with no start, `name` and `path`, gives its match no location, and choosing it opens the file, as [Results](#results) describes. Only `text` locations exist in the first stage; the other kinds are in the type from the start so a later format adds no case to code that already handles locations.

The first readers:

| Format             | Fields                                                                                                                                                                                                            |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `.md`, `.markdown` | `name`, `path`, `content`; `title`, from the front matter's `title` or else the first heading; `heading`, each heading; `tag`, the front matter's `tags` and `#tag`s; each other front-matter key by its own name |
| `.txt`             | `name`, `path`, `content`                                                                                                                                                                                         |
| `.csv`             | `name`, `path`, `content`; `header`, the first record's cells                                                                                                                                                     |
| Any other file     | `name`, `path`, `content`, read as plain text, the way the file opens in the raw view                                                                                                                             |

A field is replaceable when its text is the file's own text from its start, as written, so replace can change it in place: `content`, `heading`, a `#tag`, a front-matter value, and the `title` taken from either. `name`, `path`, and a CSV's `header` are not, the last because a quoted cell's text in the field lacks its quotes and escapes; a header cell's start is its value's first character, and a match in it opens at that start rather than at its offset, since an escaped quote, as in `"a""b"`, makes the field's offsets differ from the file's. A match in a field other than `content` usually lies at the same place as a match in `content`. The two are one match, shown with the other field's label, such as `Heading`, and counted and replaced once, so a word in a heading is neither listed twice nor replaced twice. A front-matter key named `name`, `path`, or `content` is not a field of its own, so `name:` still matches only the file name; its value is still found as content. A front matter that does not parse is searched as content only, so a broken note is still found.

A text file whose format has no reader, such as `package.json`, `notes.yaml`, or a `.ts` file, is read by the `.txt` reader, so a file Vista opens can be found; only a binary one is skipped, as [The index](#the-index) says. Skipping such files was replaced in [#159](https://github.com/gustavohrm/vista/issues/159): they stayed unfindable though they open, and the footer counted them as files that aren't text. Code and config files join the index and its memory, which the 256 MB limit below bounds as it does every other file.

A reader runs in the index's worker, so it is a function of the bytes alone, with no access to the window or the host. A reader is loaded the first time a file of its format is indexed, so a large library a later format needs, such as a PDF parser, costs nothing in a workspace without that format.

Later readers add fields of their own, such as a PDF's page text, an image's camera, date taken, and dimensions, a JSON or YAML file's keys and values, and a video's subtitles and length. Each such field is a filter by its name, as [Filters](#filters) describes, with no change to the parser.

### The index

The index lives in a Web Worker, so building it and searching it never stall typing. It holds, for each file, its folder and path, size, modification time, creation time where the host knows one, and its fields.

- **Building.** It starts when the workspace opens, reading through the adapter at most 16 files at once, the native host's limit for a scan. The view shows `Indexing 1,204 of 5,000 files…`, and a search while it builds shows the results so far with the same note.
- **What is skipped.** A file over **Largest file to open (MB)**, a binary file by the rule [Opening a file](workspaces.md#opening-a-file) uses, and a folder that can't be reached, such as one that needs permission again on the web, are not indexed. A file that isn't UTF-8 is indexed as it would open, decoded with replacement characters, and its results say **Read-only**. The view's footer counts what was skipped, as in `2 files over the 10 MB limit and 1 folder that can't be reached weren't searched.`, so a missing result has a visible reason.
- **Vista's own changes.** A save, a rename, a move, a delete, or a new file or folder updates the index at once.
- **Other programs' changes.** When the window regains focus after 30 seconds or more away, and when the user chooses **Refresh**, Vista lists the folders again, compares each file's size and modification time, and reads again only the files that changed or are new. Hosts report no changes as they happen, so this is the nearest the index can stay without a new host operation; a watch is a later change to the host contract, not a part of this one.
- **Unsaved edits.** A file open in a tab with unsaved edits is searched in its buffer, not on disk, so the results match what the user sees.
- **Memory.** The index holds at most 256 MB of field text. Past it, the remaining files are not indexed and the footer counts them. Like the CSV table's limit, it is a constant, not a setting: it protects the window.

Words and literal phrases are matched with patterns that cannot backtrack, so they never hang. A regular expression can: `(a+)+$` can take minutes on one long line. Regular expressions therefore run in a second worker, which the index sends the text to search; when a new query starts, the view closes, or a query has run for 3 seconds, that worker is ended and a fresh one started, and the index is kept. A query stopped at 3 seconds shows the results found so far and says `This regular expression took too long. Try a simpler one.` below the field. Running regular expressions in the index's worker was rejected, since ending it would lose the index and read every file again.

The index searches the text in memory directly. A word index, which finds words without reading all the text, was left out: tens of megabytes of text are searched in tens of milliseconds, and one can be added inside the index later if a measurement asks for it, with no change to the other parts.

### The query

The search field holds the whole query as text: `meeting notes -draft in:work,personal type:md modified:<30d` finds files that contain both `meeting` and `notes` and not `draft`, in the Work or Personal folders, among Markdown files changed in the last 30 days.

- **Words.** Every word must appear somewhere in the file, in any field, in any order, as in a web search, so a note with `meeting` in its title and `notes` in its body matches.
- **Phrases.** `"weekly meeting"` matches the words together, in that order.
- **Exclusion.** `-draft` leaves out the files that contain the word.
- **Case and accents.** Neither counts by default, so `programacao` finds `Programação`, as the [workspace switcher](workspaces.md#workspace-switcher) matches. The **Match case** and **Whole word** toggles, with the find bar's names and icons, apply to the whole query.
- **Regular expressions.** The **Regular expression** toggle makes all the text that isn't a filter one pattern, in JavaScript's syntax with the `u` flag, as in the find bar. Filters still apply; `in\:` writes a literal `in:` inside the pattern. A match never crosses a line break, so the results show one line per match.
- **When it searches.** 250 ms after the last key, and at once on Enter. A new query stops the one in progress.

The toggles start off when the app starts and are kept while it runs, unlike the find bar's, which start off each time it opens: a workspace search is often refined over several tries, with the view coming and going between them.

Boolean `AND` and `OR` with parentheses were rejected: a comma in a filter and `-` cover the common cases, and nesting is a syntax few users learn. Glob patterns such as `docs/**/*.md` were rejected: `in:` and `type:` say the same in words.

### Filters

A filter is `key:value`. A comma between values means any of them, and `-` before the key means none of them, as in `-in:archive`.

| Filter           | Examples                                           | Matches                                                                                                                              |
| ---------------- | -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `in:`            | `in:work`, `in:work,notes/drafts`                  | Files inside any of these workspace folders, by name, or folders within them, by `{folder}/{path}` or a path unique in the workspace |
| `type:`          | `type:md,csv`, `type:markdown`                     | Files of these formats, by extension or by kind name                                                                                 |
| `modified:`      | `modified:today`, `<7d`, `>2026-01-15`, `2026-03`  | Changed today, within the last 7 days, after a date, or within a month or a year                                                     |
| `created:`       | `created:<1y`                                      | The same, by creation time; on the desktop only                                                                                      |
| `size:`          | `size:>1mb`, `<10kb`                               | Files larger or smaller than a size                                                                                                  |
| `name:`, `path:` | `name:readme`                                      | The text only in the file name, or only in its path                                                                                  |
| A field's name   | `title:roadmap`, `tag:work,ideas`, `heading:goals` | The text only in that field, for every field a reader declares                                                                       |

A fixed key wins over a field of the same name, so `type:meeting` is always a format filter. Every reader field can also be written `field.{name}:`, as in `field.type:meeting` for a front-matter `type: meeting`, which reaches a field whatever its name; the hint below the field says so when a fixed key shadows a field the workspace's files have. Filter keys come from the fixed keys above and the field names the registered readers declare, so a reader's new field is a filter as soon as the reader exists. Keys are English in every interface language, so a query copied into a note or sent to someone using another language still works; the panel below shows translated labels and writes the English keys.

A query with filters and no words, such as `type:md modified:today`, lists every file the filters match.

Mistakes are said, not ignored, in a hint below the field:

- An unknown key, such as `colr:red`, is searched as text: `colr: isn't a filter. Searching it as text.`
- A value that can't be read says what it takes, as in `modified: takes today, a number of days such as <7d, or a date such as 2026-03.`
- `created:` in the browser says `The browser doesn't show when files were created.` and matches nothing.
- An invalid regular expression says `Invalid regex`, as the find bar does, and searches nothing.

**The Filters panel.** The **Filters** button in the view's header, left of **Refresh**, shows a panel with **Folders**, a list of the workspace's folders and their subfolders, matched as the `Ctrl+P` picker matches paths, with several to choose; **Type**, a checkbox per format; **Modified**, with `Any time`, `Today`, `Past 7 days`, `Past 30 days`, `Past year`, and a date; **Size**; and, on the desktop, **Created**. The panel edits the text in the field: choosing two folders writes `in:work,personal`, and deleting that text clears them. The field is the one source of the query, so the two never disagree. A folder whose path doesn't fit is cut from its start, as `…notes / drafts`, since its last folders tell it from its siblings. The panel floats below the field, over the results, at most 60% of the view's height and scrolling there, so showing or hiding it never moves the results. Escape in the panel or the field, or a press outside the two, hides it; a press in the field leaves it shown, so a filter typed there checks its box while the panel shows. The button carries the number of the panel's filters the field sets, as `2`, while the panel shows and while it is hidden. The explorer's right-click menu on a folder offers **Find in Folder**, which shows the view with `in:` set to that folder.

A panel without a typed syntax was rejected: a query could not be typed fast, copied, or saved, and each later format's fields would need a control of their own.

### The Search view

The rail's **Search** button is enabled while a workspace is open and shows the Search view in the explorer's column, with the rail's marked background sliding to it; **Explorer** goes back to the tree, and each keeps its state while the other shows. Below `md`, the rail's buttons sit at the top of the explorer drawer, as they do today, and the view shows in the drawer.

Two commands mirror the button, in the **Edit** category beside Find and Replace: **Find in Files**, `Ctrl + Shift + F`, shows the view with focus in the field and its text selected, taking the editor's selection when it lies on one line, as the find bar does; **Replace in Files**, `Ctrl + Shift + H`, does the same with the replace row open. Neither key is kept by the browser, and both can be changed in [Settings](shortcuts.md).

From the top, the view holds its header, with the title `Search`, a **?** whose tooltip lists five example queries, a phrase, an excluded word, a field, a folder, and a date, each with what it finds, and, on the right, **View as Tree** or **View as List** and **Collapse All** while there are results, **Filters**, and **Refresh**; the field, which grows to two lines for a long query, with the three toggles and the chevron that shows the replace row; a summary in bold such as `214 results in 80 files`, `No results`, or `Searching…`, with the **Sort** control: a toggle that reverses the order, its arrow showing which way the files run, and the chosen key's name with a chevron, whose menu lists the keys alone; the results; and the footer that counts what was skipped. The header, the field, the summary, and the results share one left edge. The field's placeholder is `Words or filters`, since the title already says Search. While the field is empty, the view shows one line on what is searched, and nothing that looks like a result. The examples' words follow the interface language, and their keys stay in English, as [Filters](#filters) says. Listing the example queries in the empty view was replaced by the tooltip: a list where the results go reads as results, and has to be read through before typing.

Results in a tab of the frame were rejected for this stage: a tab is for a file, and the rail already reserves a place for search.

### Results

Results are grouped by file.

- **A file's row** shows its format's icon, its name in a heavier weight, its folder and path in a fainter colour, as `notes / drafts`, starting with the workspace folder's name only when several are open, and its match count in a small round badge, so a column of counts reads as each file's tally rather than as numbered lines. A gap above each file's row sets the files apart. Where the row is too narrow, the folders give way first, cut from their start so the nearest folder stays in view, and the name only past the row's width. Its chevron collapses it, and **Collapse All** collapses every file.
- **A match's row** sits under its file's name, with its line number in a gutter before it, and shows its line trimmed to the match with about 24 characters before it, starting at a whole word, with the match in the find bar's highlight colour on text a step fainter than the file's name. Where the line is wider than the column, the text after the match gives way first, then the text before it, cut from its start, so the match always shows; a match wider than the column itself ends in an ellipsis. A match in a field other than `content` carries the field's label before it, such as `Title`, `Tag`, `Name`, or `Header`, so the user sees why the file matched. A word found only in a file's folders, the `path` field, is listed under `Path` only when nothing else in the file matches, or when `path:` asks for it, since a file found by its contents gains nothing from a row saying its folder holds the word too.
- **Relevance.** Each file's score weighs its matches by field, with `name` and `title` above `heading` and `tag`, above other fields, above `content`, and a whole-word match above a part of a word, and grows with the number of matches less than in proportion, so a file that says a word fifty times does not bury one that has it in its title.
- **Sort.** Relevance, the default, then Name, Modified, Size, Matches, and, on the desktop, Created; each can be reversed. Sorting reorders the results already found and never searches again. The choice is kept while the app runs. Sort is not part of the query, since it changes how the results are shown, not which files match.
- **Opening.** Choosing a match opens its file in a tab, or switches to its tab, at the match's location; a match in `name` or `path`, which has no location, opens the file in its default view, as choosing its file's row does; a text location opens in the raw view with the match selected, as Go to line switches to the raw view, since only the raw view shows the file's text exactly. Choosing a file's row opens the file in its default view. The arrow keys move through the rows and Enter chooses one.
- **Opening several.** Ctrl+click and Shift+click select several rows, and Enter opens each of their files in a tab. Opening more than 20 asks first: `Open 64 files in tabs?`
- **Dismissing.** A row's X, shown as the pointer rests on it or the keyboard reaches it, or `Delete` on the highlighted row, takes a match or a file out of the results and out of a replace.
- **Limit.** The list draws only the rows on screen, and stops at 10,000 matches with `Showing the first 10,000 results. Narrow the search to see the rest.`

A result is what the index held when the query ran. A file the index updates while results show is searched again in place, so the list follows a save without the user searching again.

### List or tree

**View as Tree** shows the results under their folders, each folder collapsible, with the workspace folders at the top only when several are open; **View as List**, the default, shows each file with its folders beside its name. In the tree, a gap above each top-level row sets its group apart. The choice is kept while the view is shown. The arrow keys move through folders as through files: Left collapses a row or goes to its parent, and Right expands it or goes to its first child.

**Show in Explorer**, which filtered the explorer's own tree to the results, was removed: a user who leaves a view expects to find it as they left it, and a filtered explorer had to be cleared to get the tree back. The tree layout gives the same folder view inside Search and leaves the Explorer untouched. The earlier objection to a second tree, that two trees that look alike and act differently leave the user asking which one they are in, did not weigh where the tree shows: only inside the Search view, under its query, with each row a result and its match count.

### Replacing across files

The replace row holds the replacement and **Replace All**. While it shows, each match's row shows the match struck through with the replacement after it, so the change is seen before it is made. With the regular expression toggle on, `$1` and `$&` stand for a group and the whole match, as in the find bar.

Replace All asks first, through the app's confirmation: `Replace 214 matches in 80 files? The files are saved.` It then, for each file still in the results:

- reads it again and compares the version read with the one the index searched; a file whose version differs changed since the search, and is skipped rather than overwritten. Otherwise it writes the file with `writeFile`, passing the version just read as `expected`, so a change landing between the read and the write is refused too, except in the instant between that check and the write, which no host can close, as [Changes on disk](workspaces.md#changes-on-disk) records. Its tab, when it has one, takes the new contents as any file changed on disk does, as [Changes on disk](workspaces.md#changes-on-disk) describes;
- skips a file open with unsaved edits, since writing it would either drop those edits or save them without being asked;
- skips a read-only file, since saving would replace its unreadable characters;
- skips each match in a field that isn't replaceable, such as a file name.

A toast says `Replaced 214 matches in 80 files.`, and the skipped files stay in the results with their reason on the row, such as `Changed since the search` or `Has unsaved changes`. There is no undo across files: a written file is changed on disk, as after a save. On the web, writing asks for write access as saving does, from the Replace All click. A folder opened in the web's fallback mode, where saving downloads a file, offers no Replace All, and the replace row says `Replacing in files isn't available for folders opened this way.`

Writing files on one confirmation is an exception to **Explicit saving** in the [core philosophy](workspaces.md#core-philosophy), recorded there: the confirmation, which names the count and says the files are saved, is the explicit act the rule asks for. Opening every changed file in a tab with unsaved edits, for **Save All**, was rejected: it keeps the rule whole but opens a tab per file, 80 for the example above.

### Failures

A file that fails to read while indexing is skipped and counted in the footer, and logged as [Errors](errors.md) describes, without a toast for each file. A failed write in Replace All keeps that file in the results with its message, worded as the errors spec words it, and the replace goes on with the others. A worker that stops is started again, the index is built again from the disk, and the view says `Search had to restart. Indexing again…`. A folder that needs permission again on the web is indexed once the user chooses **Allow access** in the explorer.

### Text

Every string in this document is written in all three [languages](languages.md) as it is added, and counts and dates follow the interface language. Filter keys and their values, such as `modified:<7d`, are not translated, for the reason [Filters](#filters) gives. The workers return matches and counts, never words, so they carry no text to translate.

### Stages

**First stage, for 0.0.4:** everything above, for `.md`, `.txt`, and `.csv`.

The first stage MUST build, even where only these three formats use them:

- the reader registry, rather than reading the three formats directly;
- locations with a kind, rather than a line and column alone;
- the `isReplaceable` flag on each field;
- filter keys taken from the readers' fields, rather than a fixed list.

These are what keep each later stage an addition.

**Later stages**, each an addition:

- **A new format**, such as JSON, YAML, PDF, images, or video, adds its reader and how its viewer opens at its locations, in the change that adds its viewer.
- **An index kept between runs**, behind the same index, once a measurement shows the first search waits too long, and with the privacy decision it needs.
- **A results table in a tab**, with sortable columns, which suits images and PDFs, and **saved searches**, both built on the same results.

### Tests

- **Readers.** Each field of each format, with its start and whether it is replaceable, and two identical headings opening at their own lines: Markdown front matter, `#tag`s, headings, the first heading as the title, and a missing or broken front matter; a CSV's header.
- **Query.** Every filter in the table, commas and `-`, phrases, words in different fields, an unknown key, `field.type:` beside `type:`, a value that can't be read, `created:` in the browser, `in\:` in a regular expression, and accented text.
- **Matching and relevance.** Each toggle, a match that would cross a line, the field weights, and a file with many body matches against one with a title match.
- **Index.** The skipped files and the footer's counts, an update after each of Vista's own changes, the size-and-date check on focus and on Refresh, a dirty buffer, and the 256 MB limit.
- **Workers.** A catastrophic regular expression is stopped at 3 seconds with its message, and the index kept; a new query stops the one in progress; a stopped worker rebuilds the index.
- **Results.** The whole match in view on a long line, after a field's label, and when wider than the column, with and without a label; a file's name and nearest folder in view on a long path, and Read-only after a long name; the line shown while the field is empty and the examples in the title's tooltip; the results in place while the Filters panel shows over them, its count of filters, and Escape and a press outside it hiding it, and a folder's own name in its list; each sort and its reverse, opening several files and the question past 20, dismissing a match and a file, the 10,000-match limit, and a match opening the raw view with it selected.
- **List or tree.** The tree's folders, levels, and keys, the workspace folders shown only when several are open, and the Explorer's tree left whole while results show.
- **Replace.** Every file left is written, and a match in a heading is replaced once; a file changed on disk after the search and before Replace All, one with unsaved edits, a read-only one, and a match in a field that isn't replaceable are skipped with their reasons; `$1` in a regular-expression replace; no Replace All in fallback mode.
- **End to end, in each host.** Search, open a match at its line, and replace in two files.
