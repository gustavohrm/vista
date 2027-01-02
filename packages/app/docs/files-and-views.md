---
title: Files and views
description: The file formats Vista opens, the views each one has, working with tabs, and creating, renaming, and deleting files and folders.
order: 3
---

# Files and views

Vista shows each file in the view that suits its format, and every format can also be read and edited as raw text. This guide covers the formats, the views, tabs, and how to manage files from the explorer.

## Formats and views

| Format                        | Opens in                                              | Other view                        |
| ----------------------------- | ----------------------------------------------------- | --------------------------------- |
| Markdown (`.md`, `.markdown`) | **Rich text**: a formatted document you edit in place | **Raw**: the Markdown source      |
| CSV (`.csv`)                  | **Table**: rows and columns you edit cell by cell     | **Raw**: the comma-separated text |
| Plain text (`.txt`)           | The raw editor                                        | None                              |

Other text files, such as `.json` or `.log`, open in the raw editor as plain text.

To switch views, use the switch at the right end of the tabs row: **Rich text** and **Raw** for Markdown, **Table** and **Raw** for CSV. Each tab keeps its own view. All views of a file edit the same text, so a change made in one shows in the other.

### Markdown

The rich text view shows headings, emphasis, lists, links, code blocks, quotations, tables, task lists, and strikethrough. Click a task's checkbox to tick it.

Images in a document show in place. A relative path is read from the document's own folder, and a path starting with `/` from the top of its workspace folder. Images from the web, with an `https` address, show in the browser; the desktop app does not load them. An image that is missing or not loaded shows its description instead. Vista never changes the image's path in your text. Pasting or dropping an image into a document is not available, and image files can't be opened on their own.

**What rich text editing can change.** Vista writes back only the blocks you edit, such as a paragraph, a list, or a table, and leaves the rest of the note as it was. Inside a block you edit, it can change how some parts are written, without changing what they mean. For example, editing a table's cell lines its columns up with spaces. A note that starts with frontmatter, a block of fields between `---` lines, keeps that block exactly as written, apart from the fields you edit in its properties, described below. [Settings](/docs/settings/#files) can hide the block instead, or open those notes in the **Raw** view. If you need a file's characters kept exactly, edit it in the **Raw** view.

**Properties.** Above the text, the rich text view shows the frontmatter's fields as a table of **Property** and **Value**, and you can edit both in place. A value shows exactly as written, such as `true`, `2026-12-03`, `[draft, ideas]`, or `"A title: with a colon"`, and you change it by typing: to turn `true` into `false`, type `false`. A value written over several lines, such as a list of `- item` lines, shows those lines in a field that grows to fit them. A value is saved to the note as you type it, and Escape puts it back as it was; a new name is applied when you leave its field or press Enter. Only the lines of the field you changed are rewritten, so comments, quoting, and the order of the other fields stay as they were. Type a name in **Add Property** to add a field at the end, and use the remove button at the end of a row to remove one; removing the last field removes the whole block. A name can't be empty, hold a colon, or repeat another field's. A block Vista can't read as a simple list of fields, such as one with nested fields, shows as written, and **Edit in Raw** opens it in the **Raw** view. To start frontmatter in a note that has none, write it in the **Raw** view.

### CSV

The table treats the first row as the column names. You edit them like any other cell.

- **Add column**, the plus at the end of the header, adds a column at the end.
- **Add row**, under the table, adds a row at the end.
- To move a row, drag its number, or focus the number and press `Shift + Up` or `Shift + Down`.

Saving keeps the file's separator, such as `;` or a tab, and its line breaks.

A file with more than 10,000 cells opens in the raw view only, because a table that large would make the window slow. The status bar then shows **Raw only**.

### The raw editor

The raw view is a text editor with line numbers, word wrap, multiple cursors, and undo. In Settings, under **Editor**, you can turn line numbers and word wrap off and turn on **Minimap** and **Vim mode**. While the raw view shows, the gear at the right end of the tabs row has the same four switches. `Alt + Z` turns word wrap on and off.

`Ctrl + G` goes to a line: type a line number, and optionally `:` and a column, then press Enter. In **Go to file**, typing `readme:12` opens the chosen file at line 12. Going to a line switches the tab to the raw view.

### Find in a file

`Ctrl + F` opens the find bar over the document, and `Ctrl + H` opens it with a replace row. Enter and `Shift + Enter` move between matches. You can match case, match whole words, or use a regular expression. Replace works only in the raw view. To search every file, see [Search the workspace](/docs/search/).

## Files Vista can't open, or opens read-only

- **Large files.** Vista doesn't open a file over 10 MB. You can change the limit in Settings, under **Files**, with **Largest file to open (MB)**, from 1 to 512.
- **Files that aren't text**, such as images or archives, don't open.
- **Text in another encoding.** Vista edits UTF-8 text. A file in another encoding, such as Windows-1252, opens read-only so its characters are not damaged, and the status bar shows **Read-only**.

## Tabs

Each file opens in its own tab. Opening a file that is already open switches to its tab.

- A dot in a tab means unsaved changes. `Ctrl + S` saves the active tab.
- Close a tab with its close button, a middle click, or `Ctrl + W` in the desktop app. In the browser it is `Alt + W`, because the browser uses `Ctrl + W` to close its own tab.
- Drag a tab to reorder it, or press `Shift + Left` or `Shift + Right` with the tab focused.
- Right-click a tab for **Close Others**, **Close to the Right**, **Close Saved**, **Close All**, and **Copy Relative Path**. The desktop app adds **Copy Path** and **Reveal in File Explorer**.

When two tabs have the same file name, each shows its folder too.

## Manage files and folders

The explorer creates, renames, and deletes files and folders in your workspace folders.

- **Create.** Rest the pointer on a folder and choose **New File** or **New Folder**, then type the name. You can also right-click a folder, or the empty space below the tree.
- **Rename.** Right-click the file or folder and choose **Rename**.
- **Delete.** Right-click and choose **Delete**, then confirm. Deleting is permanent: the file or folder does not go to your system's trash. A folder is deleted with everything in it.

Names can't contain `" * / : < > ? \ |`, can't start or end with a space, and can't end with a period. These characters are refused on every system, so a folder opened later on another system still works. A name can't match another entry in the same folder, ignoring case.

Moving a file to another folder is not available in Vista. Use your system's file manager; Vista sees the change when you return to it.

The top-level row of a workspace folder can't be renamed or deleted from Vista. Its menu has **Remove Folder from Workspace**, which leaves the folder and its files as they are.

### Changes from other programs

When you come back to Vista from another program, it checks your folders again. An open file that changed and has no unsaved changes in Vista is reloaded. If it has unsaved changes, Vista keeps them, and the status bar shows **Changed on disk**. Saving then asks before overwriting the other version.

### In browsers other than Chrome and Edge

Vista works on a copy of the folder held in the page. Creating, renaming, and deleting change only that copy, and saving downloads the file instead of writing it in place. See [Get started](/docs/getting-started/).
