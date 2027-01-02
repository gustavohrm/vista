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

The rich text view shows headings, emphasis, lists, links, code blocks, quotations, tables, task lists, strikethrough, callouts, toggles, math, and footnotes. Click a task's checkbox to tick it.

**Adding and changing blocks.** Rest the pointer on a block, such as a paragraph or a table, to see two buttons at its left. The **+** opens a menu of blocks to insert: headings, lists, **Quote**, **Callout**, **Toggle**, **Code Block**, **Math Block**, **Table**, **Image**, **Divider**, and **Footnote**. Typing `/` at the start of a line or after a space opens the same menu, and what you type next filters it. Drag the grip beside the **+** to move the block, or click it for **Turn Into**, **Duplicate**, **Move Up**, **Move Down**, and **Delete**. On a touch screen, both buttons show beside the block you are editing, and the menu moves it.

**Formatting text and links.** Select text to see the format bar: **Bold**, **Italic**, **Strikethrough**, **Inline Code**, **Inline Math**, and **Link**. Pasting a web address over selected text links the text to it. Click a link to open, edit, or remove it, or open it at once with `Ctrl` and a click. A link to a file in the workspace opens that file in a tab. [Keyboard shortcuts](/docs/keyboard-shortcuts/) lists the keys for formatting.

**Callouts, toggles, code, and math.** Click a callout's icon to change its type, such as **Note** or **Warning**. A toggle's triangle shows or hides its content without changing the file. A code block has a list of languages, which colours the code, and a button that copies it. Click a formula to edit its TeX.

**Tables.** Rest the pointer on a cell to see a handle for its row and one for its column. Click a handle to insert or delete a row or column, or to align a column, and drag it to move the row or column. The **+** buttons at the table's edges add a row or a column at the end.

**Pasting.** Markdown, and text copied from a web page or a word processor, paste with their formatting. `Ctrl + Shift + V` pastes plain text.

**Outline.** In a wide window, a note longer than the view with two headings or more shows a dash for each heading at its right edge. Rest the pointer there for the list of headings, and click one to go to it.

Images in a document show in place. A relative path is read from the document's own folder, and a path starting with `/` from the top of its workspace folder. Images from the web, with an `https` address, show in the browser; the desktop app does not load them. An image that is missing or not loaded shows its description instead. Click an image to change its path or its description, or to remove it; Vista never changes the path by itself. Image files can't be opened on their own.

Pasting or dropping a PNG, JPEG, GIF, WebP, or SVG image into a note saves the image at once, in a folder named `assets` beside the note. The note's own text is saved only when you save the note, and an image you no longer use stays in `assets` until you delete it. An image over the **Largest file to open (MB)** in [Settings](/docs/settings/#files) isn't added. In browsers other than Chrome and Edge, images can't be added this way.

**What rich text editing can change.** Vista writes back only the blocks you edit, such as a paragraph, a list, or a table, and leaves the rest of the note as it was. Inside a block you edit, it can change how some parts are written, without changing what they mean. For example, editing a table's cell lines its columns up with spaces. A note that starts with frontmatter, a block of fields between `---` lines, keeps that block exactly as written, apart from the fields you edit in its properties, described below. [Settings](/docs/settings/#files) can hide the block instead, or open those notes in the **Raw** view. If you need a file's characters kept exactly, edit it in the **Raw** view.

**Properties.** Above the text, the rich text view shows the frontmatter's fields as a table of **Property** and **Value**, and you can edit both in place. A value of `true` or `false` shows as a checkbox, a date such as `2026-12-03` as a date field, and a list, such as `[draft, ideas]` or `- item` lines, as its items, each with a button that removes it, and a field that adds one. Any other value shows exactly as written, such as `"A title: with a colon"`, in a field that grows to fit it. To type one of the first three yourself, open the options at the end of its row and choose **Edit as Text**. A value is saved to the note as you type it, and Escape puts it back as it was; a new name is applied when you leave its field or press Enter. Only the lines of the field you changed are rewritten, so comments, quoting, and the order of the other fields stay as they were. Type a name in **Add Property** to add a field at the end, and use the remove button at the end of a row to remove one; removing the last field removes the whole block. A name can't be empty, hold a colon, or repeat another field's. A block Vista can't read as a simple list of fields, such as one with nested fields, shows as written, and **Edit in Raw** opens it in the **Raw** view. To start frontmatter in a note that has none, write it in the **Raw** view.

### CSV

The table works like a spreadsheet, while the file stays plain CSV, with no formulas. It treats the first row as the column names, which you edit like any other cell.

- **Edit.** Type in a cell to replace its value, or press Enter or `F2`, or double-click it, to edit the value. `Alt + Enter` adds a line break. The bar above the table shows the whole value of the active cell, and you can edit it there too.
- **Select.** Drag across cells, or click with Shift held. Click a column's name or a row's number to select all of it, and hold `Ctrl` to add to the selection. The status bar shows the sum, average, and count of the numbers selected.
- **Copy and paste.** Cells copied from Excel, Google Sheets, or another table paste as cells, and the other way round. The table grows to fit what you paste. When you select several separate ranges, copying and cutting take the first one only.
- **Fill.** Drag the small square at the selection's corner to repeat its values, or to continue a series such as `1, 2`.
- **Add and delete.** **Add column**, the plus at the end of the header, and **Add row**, under the table, add one at the end. Click a row's number, or the arrow on a column's header, for a menu that inserts and deletes them elsewhere.
- **Move.** Drag a row's number or a column's header, or use the keys in [Keyboard shortcuts](/docs/keyboard-shortcuts/).
- **Sort and filter.** Both are in the column's menu. **Sort A to Z** and **Sort Z to A** change the order of the rows in the file. **Filter…** only hides rows, until you close the tab, and the status bar shows how many are left.
- **Alignment, wrapping, and widths.** The bar above the table aligns the selected cells and wraps their text. Drag the edge of a column's header to resize the column, or double-click the edge to fit it. These are kept on your device, never in the file.

`Ctrl + Z` undoes each of these edits to the file, and `Ctrl + Y` redoes it.

Saving keeps the file's separator, such as `;` or a tab, and its line breaks.

A file with more than 1,000,000 cells opens in the raw view only, because a table that large would make the window slow. The status bar then shows **Raw only**.

### The raw editor

The raw view is a text editor with line numbers, word wrap, multiple cursors, and undo. In Settings, under **Editor**, you can turn line numbers and word wrap off and turn on **Minimap** and **Vim mode**. While the raw view shows, the gear at the right end of the tabs row has the same four switches. `Alt + Z` turns word wrap on and off.

`Ctrl + G` goes to a line: type a line number, and optionally `:` and a column, then press Enter. In **Go to file**, typing `readme:12` opens the chosen file at line 12. Going to a line switches the tab to the raw view.

### Find in a file

`Ctrl + F` opens the find bar over the document, and `Ctrl + H` opens it with a replace row. Enter and `Shift + Enter` move between matches. You can match case, match whole words, or use a regular expression. Replace works in every view, except in a file opened read-only. It leaves a note's properties as they are, and in a CSV table with a filter, find and replace skip the hidden rows. To search every file, see [Search the workspace](/docs/search/).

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
