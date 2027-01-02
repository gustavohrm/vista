---
title: Search the workspace
description: Search every file in a workspace by words, phrases, folders, type, date, and size, sort the results, and replace across files.
order: 4
---

# Search the workspace

Search looks inside every Markdown, CSV, and other text file, such as `.json`, in the open workspace, across all of its folders. It also searches what a note says about itself, such as its title and tags.

To find a file by name, use **Go to file** (`Ctrl + P`) instead. To find text in the open file, use the find bar (`Ctrl + F`), as [Files and views](/docs/files-and-views/) describes.

## Open the Search view

Choose **Search** in the left rail, or press `Ctrl + Shift + F` (**Find in Files**). The view takes the explorer's place. **Explorer** in the rail brings the file tree back, and each keeps its state while the other shows.

If you selected text on one line of a document, `Ctrl + Shift + F` starts the search with it.

To search one folder, right-click it in the explorer and choose **Find in Folder**.

Vista reads the workspace's files when it opens, and shows `Indexing … files…` until it is done. Results found so far show in the meantime.

## Write a query

Type in the field. Vista searches a moment after you stop typing, or at once when you press Enter.

- **Words.** `meeting notes` finds files that contain both words, anywhere and in any order.
- **Phrases.** `"weekly meeting"` finds those words together, in that order.
- **Leave out a word.** `-draft` leaves out files that contain `draft`.
- **Case and accents** don't matter, so `programacao` finds `Programação`.

The three buttons in the field match case, match whole words, and treat the text as a regular expression. They stay as you set them until Vista closes.

The **?** next to the title lists example queries.

### Filters

A filter is a key, a colon, and a value, with no spaces, as in `in:work`. A comma between values means any of them: `type:md,csv`. A `-` before the key leaves those files out: `-in:archive`.

| Filter      | Example          | Finds                                                                                                |
| ----------- | ---------------- | ---------------------------------------------------------------------------------------------------- |
| `in:`       | `in:work`        | Files in a workspace folder, or a folder inside it, such as `in:work/drafts`                         |
| `type:`     | `type:md`        | Files of a format: `md`, `csv`, `txt`, or `markdown`, `text`; or any other extension, such as `json` |
| `modified:` | `modified:<7d`   | Files changed in the last 7 days                                                                     |
| `created:`  | `created:2026`   | Files created in 2026; desktop app only                                                              |
| `size:`     | `size:>1mb`      | Files larger than 1 MB                                                                               |
| `name:`     | `name:readme`    | Text in the file name only                                                                           |
| `path:`     | `path:projects`  | Text in the file's path only                                                                         |
| `title:`    | `title:roadmap`  | A note's title                                                                                       |
| `heading:`  | `heading:goals`  | Any heading in a note                                                                                |
| `tag:`      | `tag:work,ideas` | A note's tags                                                                                        |
| `header:`   | `header:email`   | A CSV file's first row                                                                               |

**Dates**, for `modified:` and `created:`, can be:

- `today`;
- a number of days, weeks, or years: `<7d` is within the last 7 days, `>2w` more than two weeks ago, `<1y` within the last year;
- a year, month, or day: `2026`, `2026-03`, `2026-03-15`;
- before or after a date: `<2026-03-15`, `>2026-01-15`.

**Sizes**, for `size:`, take `<` or `>` and a number with `kb`, `mb`, or `gb`, as in `<10kb`.

**Note fields.** A Markdown note's title comes from its front matter's `title`, or else its first heading. Its tags come from the front matter's `tags` and from `#tags` in the text. Every other front matter key can be searched by its name too: a note with `status: done` is found by `status:done`. If a key has the same name as a filter above, such as `type`, write `field.type:` to search the note's field.

A query can be filters alone. `type:md modified:today` lists every Markdown file changed today.

If Vista can't read part of a query, it says so below the field. An unknown key, such as `colr:red`, is searched as text.

The browser doesn't know when files were created, so `created:` finds nothing there.

### The Filters panel

**Filters**, in the view's header, opens a panel with **Folders**, **Type**, **Modified**, **Size**, and, in the desktop app, **Created**. The panel writes the filters into the field for you, and the field stays the one place the query lives: delete the text, and the choice clears. The button shows how many of the panel's filters are set.

### Regular expressions

With the regular expression button on, the text that isn't a filter is one pattern, in JavaScript's syntax. Filters still apply. A match never spans two lines. If a pattern runs for more than 3 seconds, Vista stops it, shows what it found, and says `This regular expression took too long. Try a simpler one.`

## Results

Results are grouped by file. Each file shows its match count, and each match shows its line with the match highlighted. A match found in a title, heading, tag, or file name is labelled with where it was found.

- **Open a match.** Click it, or select it with the arrow keys and press Enter. The file opens in the raw view, at the match. Choosing a file's own row opens the file in its usual view.
- **Open several.** `Ctrl`-click or `Shift`-click to select rows, then press Enter. Vista asks first before opening more than 20 files.
- **Dismiss.** The X on a row, or `Delete` on the highlighted row, takes a match or a file out of the results, and out of a replace.

**Sort** orders the results by **Relevance**, **Name**, **Modified**, **Size**, **Matches**, or, in the desktop app, **Created**. The arrow next to it reverses the order. Relevance ranks a match in a file's name or title above one in its text.

**View as Tree** shows the results under their folders. **View as List**, the default, shows each file with its folders beside its name. **Collapse All** folds every file.

Results show up to 10,000 matches. Narrow the query to see past that.

### What is not searched

The footer says what was skipped, so a missing result has a reason. Vista doesn't search:

- files over the **Largest file to open (MB)** limit in Settings;
- files that aren't text;
- folders it can't reach, such as one that needs permission again in the browser.

Files open with unsaved changes are searched as you see them in Vista. Changes other programs make are picked up when you return to Vista after 30 seconds or more, or when you choose **Refresh**.

## Replace across files

Choose the chevron at the start of the field, or press `Ctrl + Shift + H` (**Replace in Files**), to show the replace row. Each match then shows struck through, followed by what it will become. With regular expressions on, `$1` stands for the first group and `$&` for the whole match.

**Replace All** asks first, as in `Replace 214 matches in 80 files? The files are saved.` Once you confirm, Vista writes the changed files directly. There is no undo across files.

Vista skips a file, and keeps it in the results with the reason, when:

- it changed on disk since the search (`Changed since the search`);
- it is open in a tab with unsaved changes (`Has unsaved changes`);
- it opened read-only because it isn't UTF-8 text.

A match in a file name is not replaced.

In browsers other than Chrome and Edge, Replace All is not available, because Vista can't write files there.
