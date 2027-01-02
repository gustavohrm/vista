---
status: IMPLEMENTED
last_updated: 2027-01-02
scope: The rich text view of a Markdown note: which blocks and marks it edits and how each is written to the file, the places that insert, change, and format them, links, images, tables, code, math, footnotes, the outline, pasting, typed front matter properties, and what each costs the file's round trip.
---

# Rich Markdown editing

This document defines what the rich text view of a `.md` or `.markdown` note edits beyond the CommonMark and GFM presets [Markdown WYSIWYG editing](workspaces.md#markdown-wysiwyg-editing) describes, so that writing a note feels like a block editor such as Notion while the file on disk stays a plain Markdown file any other tool reads. The base editor, its theme, how images show, and front matter as a table of text values are owned by that section; this document adds to them and, where it says so, replaces a rule there.

## The file stays plain Markdown

Vista edits files the user owns, which other tools also read. So every block and mark the rich view offers is written as CommonMark, GFM, or one of three extensions that GitHub, Obsidian, and most Markdown viewers already show, and nothing is written that only Vista understands:

| Construct | Written as                                                      | Where another tool doesn't show it                |
| --------- | --------------------------------------------------------------- | ------------------------------------------------- |
| Callout   | GitHub's alert, `> [!NOTE]` and the quote's lines after it      | It reads as a quote whose first line is `[!NOTE]` |
| Toggle    | `<details>`, `<summary>Title</summary>`, the body, `</details>` | It shows the HTML or the body, unfolded           |
| Math      | `$x^2$` inline, and `$$` on its own line around a block         | It shows the TeX source                           |

Highlight (`==text==`), underline, and text colour are not offered: the first is shown only by some tools and printed literally by GitHub, and the others need raw HTML in the middle of a sentence. Columns, synced blocks, databases, and embeds of other pages are not offered either, since Markdown has no place for them.

**What Vista doesn't understand, it doesn't rewrite.** A construct that looks like one of the above but isn't written in the form this document gives, such as an alert type other than the five below, a `<details>` with other attributes or with no blank line before its body, or a `$` that the rule in [Math](#math) doesn't read as math, shows as a quote, an HTML block, or text, and is written back as it was read. An edit rewrites only the blocks it changes, as [Markdown WYSIWYG editing](workspaces.md#markdown-wysiwyg-editing) describes.

**Each construct has round-trip cases.** `packages/app/src/components/editor/markdown-round-trip.test.ts` asserts, for each construct here, that a file written in its form opens and is written back unchanged, and that a file that only looks like it, such as `Prices: $5 and $10.`, is written back unchanged too. A construct ships with its cases.

## Where each action lives

Each action has one visible home, as the [core philosophy](workspaces.md#core-philosophy) requires; keys and the command palette mirror it:

- **Inserting a block**: the **+** at the left of the block the pointer is on, or of the empty line the cursor is on. It opens the **insert menu** under that line. Typing `/` at the start of a line or after a space opens the same menu at the cursor, and the text typed after `/` filters it; Escape, or a space with nothing matched, closes it and leaves the `/` as typed.
- **Changing a block**: the **block handle**, the grip beside the **+**. Dragging it moves the block, and the blocks it passes slide aside, as rows do in the [CSV table](workspaces.md#csv-table); Escape puts it back. Clicking it opens the **block menu**: **Turn Into** (the text blocks of the insert menu), **Duplicate**, **Move Up**, **Move Down**, and **Delete**. A block is a paragraph, a heading, a list item with its nested items, a quote, a callout, a toggle, a code block, a math block, a table, an image, or a divider.
- **Formatting text**: the **format bar**, which shows above a selection of text: **Bold**, **Italic**, **Strikethrough**, **Inline Code**, **Inline Math**, and **Link**. It hides while the selection is being dragged and on Escape.
- **A link**: the link's own popover, as [Links](#links) describes.
- **A table's rows and columns**: the table's own handles, as [Tables](#tables) describes.

The insert menu lists, with an icon and its Markdown shortcut where it has one: **Text**, **Heading 1**, **Heading 2**, **Heading 3**, **Bulleted List**, **Numbered List**, **Task List**, **Quote**, **Callout**, **Toggle**, **Code Block**, **Math Block**, **Table**, **Image**, **Divider**, and **Footnote**. The Task List's shortcut, `[ ]` and a space, works at the start of a list item, which it turns into a task. The arrow keys move through it and Enter chooses, as in every [menu](workspaces.md#commands-and-menus).

Every item of these menus and the format bar is a command in the **Format** category, so the palette lists it with the same label and greys it out outside the rich text view. The keys are the editor's own, as for Undo, so they are shown as hints and are not customizable: `Ctrl+B`, `Ctrl+I`, `Ctrl+E` for inline code, `Ctrl+Alt+X` for strikethrough, `Ctrl+K` for a link, `Ctrl+Alt+0` to `Ctrl+Alt+3` for text and the headings, `Ctrl+Alt+7` and `Ctrl+Alt+8` for the lists, `Ctrl+Alt+C` for a code block, `Ctrl+Shift+B` for a quote, and `Alt+Shift+Up` and `Alt+Shift+Down` to move the block the cursor is in.

On a touch screen, which has no pointer to rest, the **+** and the handle show beside the block the cursor is in, the block menu's **Move Up** and **Move Down** move it instead of dragging, and the format bar shows above a selection as it does with a mouse.

## Blocks

**Callout.** A quote whose first line is `[!NOTE]`, `[!TIP]`, `[!IMPORTANT]`, `[!WARNING]`, or `[!CAUTION]`, the five GitHub shows, in any case of letters, with nothing after the marker on its line. It shows as a box with the type's icon and colour from the theme's palette and its body below. Clicking the icon opens a menu of the five types, which rewrites the marker only, in upper case. The marker line is not text the user edits. A quote whose marker is another word, or has text after it, such as Obsidian's `> [!note] Title`, stays a quote.

**Toggle.** Written exactly as:

```markdown
<details>
<summary>Title</summary>

Body in Markdown.

</details>
```

It shows as a disclosure triangle, the summary as editable text, and the body as blocks below. Clicking the triangle shows or hides the body in the view and never changes the file; a toggle written with `<details open>` starts shown, and one without starts hidden, and opening it doesn't add `open`. The summary is plain text: Markdown inside `<summary>` would show literally in most tools.

**Code block.** A **language picker** at the block's top right lists the languages Vista highlights and **Plain Text**, and writes the choice as the fence's language tag, which is kept as written whatever it is. The code is highlighted with CodeMirror's language support, `@codemirror/language-data`, loading each language the first time a block uses it, with the theme's colours, so a note without code loads no grammar. A tag Vista has no grammar for shows the code plain. A **Copy** button beside the picker copies the code.

**Math.** Rendered with KaTeX, loaded the first time a note holds math. Clicking rendered math shows its TeX in a field in place, rendered again when the field loses focus or on Escape; TeX that fails to render shows its source in the error colour, with KaTeX's message as a tooltip, and is written as typed. Inline math follows Pandoc's rule, so prices aren't read as math: `$` opens math only when the character after it isn't a space, and closes it only when the character before it isn't a space and the one after it isn't a digit. A `$` that isn't math is written as it was read, with no `\` added before it.

**Footnote.** GFM footnotes, which the editor already parses, show their reference as a superscript number, in order of appearance, with the footnote's text as a tooltip; clicking it scrolls to the definition. A definition shows where it is written in the note, under a hairline, with its label and its text, edited in place. **Footnote** in the insert menu adds a reference at the cursor and its definition at the end, labelled with the next free number, and puts the cursor in the definition.

**Divider.** `---`. Where dashes would read as something else, `***`: in a list item or a callout, where they can end up right under text and make it a heading, and at the start of a note, where they can read as [front matter](workspaces.md#front-matter).

## Links

Clicking a link, or moving the cursor into one, shows its popover under it: the destination, **Open**, **Edit**, and **Remove Link**. `Ctrl+click` opens it without the popover.

- **Open** opens an `http`, `https`, or `mailto` link through the adapter's `openUrl`, which the desktop host already scopes to those schemes, as [Platform-specific implementations](workspaces.md#platform-specific-implementations) describes; the web host opens a new browser tab. A link to a file in the workspace, relative to the note or starting with `/` for the folder's root, as images resolve, opens that file in a tab, at the heading its `#fragment` names when it has one. A link that is neither, such as a `file:` link, shows no **Open**.
- **Edit** turns the popover into two fields, the text and the destination; Enter applies, Escape cancels.
- **Link** in the format bar, and `Ctrl+K`, open the same two fields for the selection. Pasting a URL over a selection of text links the text to it, except over code, whose text it replaces, since code holds no link.

A link's text and destination are written as `[text](destination)`. Wiki links (`[[note]]`) are not written, since they are not Markdown, but one already in a note stays as it was when its text is edited, without the `\[` that other tools would read as plain text; links between notes belong to the graph view and backlinks on the [roadmap](../roadmap.md).

## Images

Beyond the image view [Images](workspaces.md#markdown-wysiwyg-editing) describes:

- **Clicking an image** shows its popover: its path and its alt text, each edited in place, and **Remove Image**.
- **Image** in the insert menu adds an image with its popover open on an empty path, which shows as the placeholder until a path is typed.
- **Pasting or dropping an image file** saves it in a folder named `assets` beside the note, created when missing, as `{note name}-{n}.{extension}` with the lowest `n` free, and inserts `![](assets/{file name})` where it was pasted or dropped. PNG, JPEG, GIF, WebP, and SVG are taken; another file shows a toast that names it and says only images can be added. An image larger than **Largest file to open (MB)** isn't saved, and the toast says so with the limit.
- **Saving the image is the explicit act.** Pasting or dropping writes the image file at once, through the adapter's `createDirectory`, `createFile`, and `writeFile`, while the note's new line waits for Save like any edit. This is an exception to [Explicit saving](workspaces.md#core-philosophy), scoped to images pasted or dropped into a note and permanent: holding the bytes until Save would lose them with the tab, and the paste is the act that asks for them. An image left by a note that is never saved stays in `assets`, where the user can delete it.
- A read-only note, a note in a folder opened in the web's fallback mode, which can't create files, and a note that hasn't been saved to a folder show a toast that says why the image can't be added.

## Tables

Hovering a cell shows a handle on its row's left edge and its column's top edge, and a **+** at the table's right edge and under its last row:

- The **+** at the right adds a column after the last one, and the one below adds a row, as in the [CSV table](workspaces.md#csv-table).
- A row's handle opens **Insert Row Above**, **Insert Row Below**, **Move Up**, **Move Down**, and **Delete Row**; a column's opens **Insert Column Left**, **Insert Column Right**, **Move Left**, **Move Right**, **Align Left**, **Align Center**, **Align Right**, and **Delete Column**. Dragging a handle moves the row or column. The header row can't be moved or deleted, since GFM requires it, and **Delete Row** on the only row below it and **Delete Column** on the only column are disabled.
- Alignment is written in the delimiter row, as `:---`, `:---:`, and `---:`, and shows in every cell of the column.
- **Table** in the insert menu adds a table of three columns, a header, and two rows. Typing `|3x3|` and a space does the same, with the size typed.

A cell holds inline text, as GFM allows; a line break inside a cell is not offered.

## Pasting

- **Markdown text** pasted as plain text, such as from another editor or a terminal, is read as Markdown, so `## Plan` pasted becomes a heading. Text with no Markdown in it pastes as paragraphs.
- **HTML**, such as from a web page or a word processor, is converted into the blocks and marks above; what has no counterpart, such as a colour, is dropped and its text kept.
- `Ctrl+Shift+V` pastes as plain text, read as neither.
- Copying from the rich view puts the Markdown on the clipboard as plain text, and the rendered HTML beside it, so pasting into another Markdown editor keeps the formatting.

## Outline

From the `lg` breakpoint up, a note with two headings or more that is longer than its view shows its outline at the view's right edge: a short dash for each heading, shorter for each of the first two levels below the note's highest, that opens into the list of headings as the pointer rests on it, the heading in view marked. Clicking a heading scrolls to it. A note that fits in its view has nothing to scroll to and shows no outline. The outline is not a panel and has no toggle: it takes the empty margin and nothing when there isn't one. Below `lg`, there is no outline.

## Typed properties

For three kinds of values, this applies instead of "Values as written" in [Editing properties](workspaces.md#front-matter), which holds for every other value. The type is read from the value as written, and nothing about it is stored, so another tool reads the same field:

- **Yes or no.** A value of exactly `true` or `false` shows as a checkbox. Checking it writes `true` or `false`.
- **Date.** A value that is exactly a date, `YYYY-MM-DD`, shows as a date field, which takes typing and has a calendar. Changing it writes the new date in the same form.
- **List.** A list written as `[a, b]` or as `- a` lines shows as chips, each with a remove button, and a field at the end that adds a chip on Enter or a comma. The list is written back in the form it was read, flow or block; an unchanged item keeps its quoting, and a new item is quoted only when YAML needs it, such as for a `:` followed by a space. Removing the last chip writes `[]` in either form.

A field shows as text when its value is anything else, including a date with a time or a list that holds a map. An **Edit as Text** item in the row's menu shows any typed field as its text, as written, until the note is closed. Adding a property adds a text value.

## Out of scope

- Comments, mentions, and collaboration.
- Templates and pages within pages.
- Wiki links and backlinks, which the graph view on the roadmap owns.
- Resizing images, since Markdown has no width for an image.
- An image viewer for image files, which [Images](workspaces.md#markdown-wysiwyg-editing) lists as not built.

## Dependencies

The insert menu, block handle, format bar, and popovers are built on the ProseMirror that Milkdown already carries, through `@milkdown/prose` and `@milkdown/utils` at the version of `@milkdown/core`, rather than on Milkdown's slash, tooltip, and block plugins, whose fixed markup and positioning the app's own menus would have to undo. Copying and pasting are a plugin of Vista's own too, `packages/app/src/components/editor/markdown-clipboard.ts`, because [Pasting](#pasting) decides when text is read as Markdown. The rich view also uses `@codemirror/language-data` for code highlighting, and `katex` with `remark-math` for math. Each grammar and KaTeX load when a note first needs them, so a note with neither costs nothing more to open.

## Testing

Each construct ships with the round-trip cases [above](#the-file-stays-plain-markdown). Component tests cover each menu and its command, the popovers, the table handles, the image paste and its refusals, and the typed properties written back in their own form; end-to-end tests cover inserting a block with `/`, moving one with the handle, and pasting an image in the web host.
