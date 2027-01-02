---
title: Keyboard shortcuts
description: Vista's default keyboard shortcuts, and how to add, remove, and reset the keys for any command in Settings.
order: 5
---

# Keyboard shortcuts

Every command in Vista can be given keys, including the many that have none by default. A command can have several keys, and any of them runs it.

## Default shortcuts

| Command           | Keys                                                                                    |
| ----------------- | --------------------------------------------------------------------------------------- |
| Open Folder…      | `Ctrl + O`                                                                              |
| New File          | `Ctrl + N` in the desktop app, none in the browser                                      |
| Save              | `Ctrl + S`                                                                              |
| Close Tab         | `Ctrl + W` in the desktop app, `Alt + W` in the browser                                 |
| Close All Tabs    | `Ctrl + Shift + W` in the desktop app, `Alt + Shift + W` in the browser                 |
| Next Tab          | `Ctrl + Tab`, `Ctrl + PageDown` in the desktop app, `Alt + PageDown` in the browser     |
| Previous Tab      | `Ctrl + Shift + Tab`, `Ctrl + PageUp` in the desktop app, `Alt + PageUp` in the browser |
| Move Tab Left     | `Ctrl + Shift + PageUp` in the desktop app, none in the browser                         |
| Move Tab Right    | `Ctrl + Shift + PageDown` in the desktop app, none in the browser                       |
| Find              | `Ctrl + F`                                                                              |
| Replace           | `Ctrl + H`                                                                              |
| Find in Files     | `Ctrl + Shift + F`                                                                      |
| Replace in Files  | `Ctrl + Shift + H`                                                                      |
| Go to File        | `Ctrl + P`                                                                              |
| Go to Line        | `Ctrl + G`                                                                              |
| Show All Commands | `Ctrl + Shift + P`                                                                      |
| Explorer          | `Ctrl + Shift + E`                                                                      |
| Raw Text          | `Ctrl + /`                                                                              |
| Word Wrap         | `Alt + Z`                                                                               |
| Settings…         | `Ctrl + ,`                                                                              |

A few keys differ in the browser, because the browser keeps them for itself, such as `Ctrl + W` to close its own tab and `Ctrl + N` for a new window. Where it does, Vista uses `Alt` instead, or has no key.

Commands such as **Save All**, **New Folder**, and **Vim Mode** have no key until you give them one. **Show All Commands** lists every command with its current key, so you can run any of them from the keyboard.

## Change a shortcut

Open Settings with the gear in the left rail or `Ctrl + ,`, and choose **Keyboard Shortcuts**. The list shows every command by category, with its keys. The field at the top, **Search commands or keys**, filters it by a command's name or by a key, so you can find out what `Ctrl + L` does.

### Add a key

1. Rest the pointer on the command's row, or reach it with the keyboard, and choose **Add Shortcut**.
2. Press the keys you want, such as `Ctrl + L`.

The key is added at once and works everywhere. To cancel, press Escape or click elsewhere. Escape and Tab can't be recorded, because they end recording and move focus.

A new key goes after the command's other keys. Menus and tooltips show only the first key; Settings shows them all.

### A key another command uses

If the key belongs to another command, Vista says which one, as in `Ctrl + G is used by Go to Line.` Choose **Replace** to move the key to this command. The other command keeps its other keys. **Cancel** keeps recording, so you can press a different key.

### Remove a key

Rest the pointer on the key you want to remove and choose the ✕ that takes its place. A command can be left with no key.

### Reset

A changed command shows its default under its name, as in `Default: Ctrl + G`. **Reset to Default**, beside **Add Shortcut**, restores it. If another command has since taken one of its default keys, Vista asks before taking it back.

**Reset all**, in the **Reset** group at the end of the section, restores every command after you confirm.

## Keys Vista refuses

Some keys can't be recorded. Vista shows the reason below the key.

- **A key without Ctrl or Alt.** A letter, a digit, or a symbol on its own, or with only Shift, would stop that character from being typed. `F1` to `F12` are allowed on their own.
- **Ctrl + Alt with a letter, digit, or symbol.** On Windows, the AltGr key works as `Ctrl + Alt`, and many keyboard layouts use it to type characters, such as `@` on a Spanish keyboard. `Ctrl + Alt` with an arrow or a function key is allowed.
- **Keys the browser keeps.** In the browser, `Ctrl + N`, `Ctrl + Shift + N`, `Ctrl + T`, `Ctrl + Shift + T`, `Ctrl + W`, `Ctrl + Shift + W`, `Ctrl + Tab`, and `Ctrl + Shift + Tab` never reach Vista. Pressing one while recording does what the browser does with it, such as opening a new tab. The desktop app has no such limit, but keys your system uses, such as `Alt + F4`, never reach it.
- **The editor's own keys,** listed below.
- **A key the command already has.**

## Keys you can't change

These keys belong to the editors and every text field, so they can't be changed or given to another command. Settings lists them with `The editor handles this key.`

| Command                | Keys                 |
| ---------------------- | -------------------- |
| Undo                   | `Ctrl + Z`           |
| Redo                   | `Ctrl + Y`           |
| Cut                    | `Ctrl + X`           |
| Copy                   | `Ctrl + C`           |
| Paste                  | `Ctrl + V`           |
| Select All             | `Ctrl + A`           |
| Select Line            | `Alt + L`            |
| Add Next Occurrence    | `Ctrl + D`           |
| Select All Occurrences | `Ctrl + Shift + L`   |
| Add Cursor Above       | `Ctrl + Alt + Up`    |
| Add Cursor Below       | `Ctrl + Alt + Down`  |
| Bold                   | `Ctrl + B`           |
| Italic                 | `Ctrl + I`           |
| Strikethrough          | `Ctrl + Alt + X`     |
| Inline Code            | `Ctrl + E`           |
| Link                   | `Ctrl + K`           |
| Text                   | `Ctrl + Alt + 0`     |
| Heading 1              | `Ctrl + Alt + 1`     |
| Heading 2              | `Ctrl + Alt + 2`     |
| Heading 3              | `Ctrl + Alt + 3`     |
| Bulleted List          | `Ctrl + Alt + 8`     |
| Numbered List          | `Ctrl + Alt + 7`     |
| Quote                  | `Ctrl + Shift + B`   |
| Code Block             | `Ctrl + Alt + C`     |
| Move Up                | `Alt + Shift + Up`   |
| Move Down              | `Alt + Shift + Down` |

Select Line and the occurrence and cursor commands work in the raw view only. The formatting keys, from **Bold** to **Move Down**, work in the rich text view only.

Other keys the raw editor or Vim mode use, such as Vim's `Ctrl + R`, can be given to a command. The command then wins over the editor for that key.

## Other keys

A few keys work in one place and aren't commands:

- `Shift + Left` and `Shift + Right` move the focused tab.
- In a CSV table, the arrows, Tab, and Enter move between cells, `Ctrl` with an arrow goes to the edge of the data, and Shift with an arrow extends the selection. Delete clears the selected cells.
- `F6` moves from a CSV table to the bar above it, and `Shift + F6` back.
- Left from a CSV table's first column focuses the row's number, and Up from a column's name focuses the column. There, `Shift + Up` and `Shift + Down` move the row, and `Shift + Left` and `Shift + Right` the column.
- `Shift + Delete` removes the highlighted workspace from Recent in the workspace switcher.
- Enter and `Shift + Enter` go to the next and previous match in the find bar.

## Where your choices are kept

Your shortcuts are saved with Vista's other settings. The browser and the desktop app keep separate settings, so a change in one doesn't reach the other. Chords, a sequence such as `Ctrl + K` then `Ctrl + S`, are not supported.
