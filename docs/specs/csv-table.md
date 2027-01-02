---
status: IMPLEMENTED
last_updated: 2027-01-02
scope: The table view of a CSV file: the grid and its keys, selection, the cell bar, copying and pasting ranges, inserting, deleting, and moving rows and columns, sorting, filtering, alignment, column widths, wrapping, the fill handle, undo, the selection's sum, how large a file the table opens, and what Vista stores about a table on the device.
---

# CSV table

This document defines the table view of a `.csv` file, so that working in a CSV file feels like working in a spreadsheet such as Excel while the file on disk stays a plain CSV any other tool reads. [CSV table](workspaces.md#csv-table) keeps what it defines about the header, the file's separator and line breaks, the final line break, the table's place in the frame, and moving a row by its number; this document adds to it.

## The file stays plain CSV

A CSV file holds text in rows and columns and nothing else. Every edit the table makes is to that text: a cell's value, the order of rows and columns, and which rows and columns there are. How the table looks, its alignment, column widths, wrapping, and filters, is never written into the file, so another tool reads exactly the data it read before. What the table remembers about its look is kept on the device, as [What the device keeps](#what-the-device-keeps) describes.

Formulas are not offered. A CSV file can't hold a formula's result, so `=SUM(B2:B9)` typed in a cell is written and shown as that text, as every cell is; Excel would compute it on opening and other tools would show the text. The selection's sum in the status bar, as [The selection's figures](#the-selections-figures) describes, covers the common need without writing anything.

## The grid

The table draws only the rows and columns in view, plus a few beyond each edge, so its cost follows the window, not the file. The header row and the row numbers stay in view while the table scrolls.

**How large a file opens in the table.** `MAX_TABLE_CELLS` in `packages/app/src/domain/csv.ts` is 1,000,000 cells, counted as the widest record's cells times the number of records. It is the largest of the sizes measured at which opening a file of short values, from the click to the first rows drawn, takes under one second and scrolling keeps 60 frames a second. On 2026-12-21, in the web build in Chromium on an 8-core desktop, opening took 203 ms at 100,000 cells, 242 ms at 250,000, 482 ms at 500,000, and 628 ms at 1,000,000, as `pnpm --filter=@vista/web measure` reports. A larger file opens in the raw view, as [CSV table](workspaces.md#csv-table) describes.

**The active cell.** One cell is active, drawn with the accent's outline. Clicking a cell makes it active.

| Key                     | Does                                                                                           |
| ----------------------- | ---------------------------------------------------------------------------------------------- |
| Arrows                  | Move the active cell                                                                           |
| `Tab`, `Shift+Tab`      | Move right or left, to the next row's first cell after the last column                         |
| `Shift+Enter`           | Move up                                                                                        |
| `Ctrl` + an arrow       | Move to the edge of the data in that direction, as in Excel                                    |
| `Home`, `End`           | The row's first or last cell                                                                   |
| `Ctrl+Home`, `Ctrl+End` | The first cell of the header, the last cell of the last row                                    |
| `PageUp`, `PageDown`    | A screen up or down, counted in rows of one line                                               |
| `Shift` with a motion   | Extend the selection: with the arrows, `Home`, `End`, and the page keys                        |
| `Ctrl+A`                | Select every cell                                                                              |
| `F2`, `Enter`           | Edit the active cell, the cursor at its end                                                    |
| Typing a character      | Edit the active cell, replacing its value with what is typed                                   |
| `Delete`, `Backspace`   | Clear the selected cells                                                                       |
| `Escape`                | While editing, put the cell back as it was; otherwise, reduce the selection to the active cell |

While a cell is edited, the arrow keys move the cursor in its text, `Enter` writes the value and moves down, `Shift+Enter` up, and `Tab` writes it and moves as above, and `Alt+Enter` adds a line break to the value, which CSV quotes. A double click edits the cell under the pointer. Since `Tab` moves between cells, the grid takes focus as one control, at its active cell, and `F6` moves focus from it to the cell bar and `Shift+F6` back, so the keyboard can always leave the grid.

**Selection.** Dragging across cells, or `Shift+click`, selects a range. Clicking a column's header selects the column, with its name as the active cell, and clicking a row number selects the row; `Shift+click` on them selects several, since dragging a row number moves the row and dragging a header moves the column. Clicking a header or number inside a selection of several whole columns or rows keeps the selection, so its menu and a drag act on all of them. `Ctrl+click` adds a cell, row, or column to the selection. The selected cells have the selection's fill; the active cell keeps its outline inside it.

## The cell bar

A bar above the table, the table's first row of controls, shows the active cell's whole value in a field that grows with the value's line breaks to five lines and then scrolls; a long value without line breaks stays on one line that scrolls. The field doesn't repeat where the active cell is, which its outline, its column's header, and its row number already show; a screen reader reads it as the field's name, such as `Value of Price, row 4`. Editing the field edits the cell, as typing in the cell does, and `Enter` writes it, `Alt+Enter` adds a line break, and `Escape` puts it back. The bar is where a value too long for its cell is read and edited.

At the bar's right end, buttons act on the selection: **Align Left**, **Align Center**, and **Align Right**, pressed when the whole selection has that alignment, and **Wrap Text**, pressed when every column the selection touches wraps. They are the home of these actions, as the [core philosophy](workspaces.md#core-philosophy) requires; the right-click menu mirrors them.

## Text that doesn't fit

A value wider than its column is cut at the column's edge with `…`. Resting the pointer on a cut cell shows the whole value in a tooltip, after the tooltip delay [Shell layout](workspaces.md#shell-layout) gives, up to 500 characters, with `…` after that. The cell bar always shows it all.

**Wrap Text** on a column shows each of its values on as many lines as it needs, and each row is as tall as its tallest wrapped cell. A column that doesn't wrap shows one line, with a value of several lines shown up to its first line break and `…`.

## Alignment

A cell is aligned left, centre, or right. Its alignment is, from the first that applies:

1. The cell's own, set with the selection a range of cells.
2. Its row's, set with whole rows selected.
3. Its column's, set with whole columns selected.
4. Automatic: right for a [number](#the-selections-figures), left for anything else.

Setting an alignment for whole rows or columns clears the cells' own alignment inside them, so what was just chosen is what shows. **Align Left** on a column of numbers keeps them left; there is no button that returns to automatic, since choosing the alignment it would give does the same.

## Rows and columns

A column's header shows a chevron while the pointer is on it, which opens the **column menu**: **Insert Column Left**, **Insert Column Right**, **Sort A to Z**, **Sort Z to A**, **Filter…**, and **Delete Column**. A row's number opens the **row menu** on click: **Insert Row Above**, **Insert Row Below**, and **Delete Row**. These menus are the home of these actions. With several columns or rows selected, the insert and delete items act on all of them, and their labels say so, as **Delete 3 Columns**. The header row has no **Insert Row Above** and can't be deleted, since it is the column names. **Add column** and **Add row** at the table's edges stay, as [CSV table](workspaces.md#csv-table) describes.

Right-clicking a cell opens a menu that mirrors these, for the selection: **Cut**, **Copy**, **Paste**, the insert and delete items for its rows and columns, the sort and filter items for its column, and the alignment and **Wrap Text** of the cell bar.

**Moving.** A row moves as [CSV table](workspaces.md#csv-table) describes. A column moves the same way, by dragging its header, the columns it passes sliding aside, `Escape` putting it back; a press that doesn't move acts as a click does. The keyboard reaches the row numbers as a column before the first and the headers' move handles as a row above the header, as a grid's row headers are: `Left` from a row's first cell focuses its number and `Up` from a header cell its column's handle, which outlines the whole header; on them the arrows move between numbers or handles, `Shift+Up` and `Shift+Down` on a number or `Shift+Left` and `Shift+Right` on a handle move the line one place, and `Right`, `Down`, or `Escape` return to the cells. Several selected rows or columns move together. Moving rewrites the order of the fields in every record, header included.

**Sorting** rewrites the order of the rows below the header in the file, as in Excel, so it is an edit that marks the tab unsaved and can be undone. It is stable, and it compares numbers as numbers and other values in the interface language's order, ignoring case, with empty cells last in both directions.

**Filtering** hides rows in the view and never changes the file. **Filter…** opens a panel under the header with a field that keeps the rows whose value in the column contains its text, ignoring case, and a list of the column's distinct values, up to 1,000, each with a checkbox, and **Select All**. A filtered column's header shows a filter icon, and the status bar says `12 of 200 rows` while any filter is set. The column menu then has **Clear Filter**, and the right-click menu **Clear All Filters**. Rows added while a filter is set stay shown until the filter changes. Find and Replace pass over hidden rows, so **Replace All** never changes a value the user can't see; changing a filter searches again. Filters last while the tab is open and are not kept: a filter forgotten across sessions would hide rows the user no longer knows are hidden.

## Copying and pasting

**Copy** puts the selection on the clipboard as tab-separated text, rows on lines, which Excel, Sheets, and other tables paste as cells, and as an HTML table beside it. A selection of several ranges copies the first. **Cut** copies and then clears the cells it copied, never one the clipboard doesn't hold. **Paste** reads tab-separated text, or an HTML table, into cells from the active cell:

- What is pasted is written over the cells from the active cell right and down. Rows and columns are added at the end when it reaches past them, so pasting a range from Excel into an empty table builds it.
- A single value pasted onto a selection of several cells is written into every cell of the selection.
- Plain text with no tab and no line break is one value.
- Pasting into a cell being edited pastes the text into its value, as any field does.

## The fill handle

The selection's bottom-right corner has a small square. Dragging it down or right repeats the selection's values into the cells it covers, as in Excel. When the selection is a column or row of two or more numbers that grow by the same step, such as `1, 2` or `10, 20, 30`, the step continues instead. Fill writes cells, so it can be undone like any edit.

## Undo

Every edit the table makes, to a cell, a paste, a fill, an insert, a delete, a move, or a sort, is one step in the table's history, which **Undo** (`Ctrl+Z`) and **Redo** (`Ctrl+Y`, `Ctrl+Shift+Z`) walk, and which puts the selection back where the edit was. While a cell is edited, these keys act on its text. An edit from another view, such as the raw view, or a change on disk, clears the table's history, since the rows and columns it remembers may no longer be where it left them.

## The selection's figures

When the selection holds two or more cells and at least one number, the status bar shows `Sum`, `Average`, and `Count` of its numbers, in the interface language's number format. A number is a value that is, after its spaces are trimmed, an optional `-`, digits, and an optional decimal part after `.`, or after `,` in a file whose separator isn't a comma. Digits grouped with a separator, such as `1,000`, a currency sign, or a percent are not numbers, since their reading depends on a locale the file doesn't state. Automatic alignment uses the same rule.

## What the device keeps

The table keeps, for each file, its alignments, column widths, and wrapped columns on the device, in `localStorage` under `vista.tables`, so they come back when the file opens again, in any workspace that holds it, after a restart. Nothing about a table is written to the folder.

```json
{
  "version": 1,
  "files": {
    "{folderId}/{path}": {
      "usedAt": 1766300000000,
      "columns": { "0": { "width": 180, "align": "right", "wrap": true } },
      "rows": { "4": { "align": "center" } },
      "cells": { "4,2": { "align": "left" } }
    }
  }
}
```

- **Positions.** Columns and rows are numbered from 0, rows counting the header, as the file holds them. An insert, delete, move, or sort in the table moves what is kept with its row or column; an edit in another view or another program can't be followed, so what is kept stays at its position.
- **Moves.** Renaming or moving the file in Vista's explorer moves its entry, and deleting it deletes its entry. A file renamed elsewhere starts with nothing kept.
- **Bounds.** At most 500 files, the least recently used dropped first, and per file only what differs from the defaults. A file's entry is dropped when its file is found to be gone.
- **Reading it.** A value that is missing, of the wrong type, or out of range is ignored, field by field, as [Editor settings](workspaces.md#editor-settings) describes for settings: a width is a whole number from 40 to 2,000, an alignment one of `left`, `center`, and `right`. When the store can't be read or written, the table shows its defaults and the session's changes still apply until the tab closes.

A column is 120 pixels wide by default. Dragging the edge of its header resizes it, and double-clicking the edge fits it to its widest value in view, up to 600 pixels.

## Commands

The menu items above are commands in the **Table** category, enabled only in the table view, so the palette lists them with the same label as their home: Insert Row Above, Insert Row Below, Insert Column Left, Insert Column Right, Delete Rows, Delete Columns, Sort A to Z, Sort Z to A, Filter, Clear All Filters, Align Left, Align Center, Align Right, and Wrap Text. The grid's keys above are the table's own, as the editors' keys are, so they show as hints and are not customizable.

## Touch

A tap makes a cell active, a second tap edits it, and a long press opens the right-click menu. Dragging scrolls; a selection is extended by dragging the handles at its corners. Moving a row or column by dragging is off on touch, and the menus move them instead with **Move Up**, **Move Down**, **Move Left**, and **Move Right**, which show on touch screens only.

## Out of scope

- Formulas, as [The file stays plain CSV](#the-file-stays-plain-csv) says.
- Number, date, and currency formats beyond automatic alignment.
- A header row that can be turned off: the first record is the header, as [CSV table](workspaces.md#csv-table) decides.
- Freezing columns other than the row numbers.
- Merged cells, colours, and borders.

## Testing

Unit tests cover the grid's key handling, the selection, the paste rules, the fill step, the sort order, the number rule, and reading `vista.tables` field by field. Component tests cover each menu item and command, the cell bar, filtering, and undo across each kind of edit. End-to-end tests cover pasting a range copied from another table, moving a column, and the kept alignment coming back after a reload. The file's round trip keeps its existing tests in `packages/app/src/domain/csv.test.ts`, sorting and moving columns included.
