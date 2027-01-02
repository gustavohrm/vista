---
status: APPROVED
last_updated: 2027-01-02
scope: Links between the files of a workspace, which ones count and how each is resolved, the link index, the backlinks a note shows, the graph view behind the left rail's Graph button, and the stages they ship in.
---

# Graph view and backlinks

This document adds two ways to see how a workspace's notes connect: the notes that link to the open one, under its text, and a graph of the whole workspace behind the rail's **Graph** button. Both read one list of links, so they never disagree. Sections marked **Current behavior** are facts from the code. Sections marked **Direction** are the design, of which only the first [stage](#stages) is built.

## Current behavior

- **The Graph button** is in the left rail, disabled, with the tooltip `Coming soon`, as [Shell layout](workspaces.md#shell-layout) describes.
- **Markdown links** to files in the workspace open from the rich text view, as [Links](rich-markdown.md#links) describes. `resolveLinkTarget` (`packages/app/src/domain/link-target.ts`) resolves a destination to a web address, a file, or a heading, from the note's folder or from the workspace folder's root when it starts with `/`.
- **Wiki links**, such as `[[Plan]]`, are plain text in the rich text view. Editing a block leaves the ones in it as they were written, as [Links](rich-markdown.md#links) describes.
- **The search index** ([Workspace search](search.md#the-index)) reads every note in a Web Worker and already follows saves, moves, deletes, unsaved edits, and changes made by other programs.

## Direction

### Links that count

A link counts when it is in a Markdown note's text and names a file in the same workspace folder:

| Written                                                | Links to                                            |
| ------------------------------------------------------ | --------------------------------------------------- |
| `[the plan](notes/plan.md)`, `[the plan](/plan.md#q1)` | The file at that path, as opening the link does.    |
| `[the plan][p]`, with `[p]: plan.md` elsewhere         | The same, for a reference link.                     |
| `[[Plan]]`, `[[Plan#Goals]]`, `[[Plan\|the plan]]`     | The note with that name.                            |
| `[[projects/Plan]]`                                    | The note with that name in a folder so named.       |
| `[[data.csv]]`                                         | The file with that name, extension included.        |
| `![[Plan]]`                                            | The same as `[[Plan]]`: Vista shows no embed of it. |

These do not count: web and mail addresses, images, a link to a heading in the same note, anything inside code, and front matter values. A link whose file does not exist is ignored rather than drawn as an empty node: it cannot be opened, and a misspelled name would look like a note. A link never reaches another workspace folder, as opening one does not today.

Vista reads wiki links and never writes them: **Link** keeps writing `[text](destination)`, which every Markdown tool opens. A wiki link already in a note MUST stay as written when its block is edited.

### Notes with the same name

`[[Plan]]` gives a name, not a path, so two notes can match it. Case is ignored, and the first of these wins:

1. the note in the linking note's own folder;
2. the one fewest folders below the workspace folder's root;
3. the first by path, in alphabetical order.

For example, with `Plan.md` and `work/Plan.md`, `[[Plan]]` written in `work/week.md` links to `work/Plan.md`, and written in `home/week.md` links to `Plan.md`. A link that means another one says so with a folder, as in `[[home/Plan]]`. The rule gives the same answer on every machine, since it uses nothing but paths.

### The link index

Links are kept in the search index's worker rather than in an index of their own. The Markdown reader also returns each link as written, with its line, and the index resolves them when asked, since a move, a new file, or a delete can change what a name resolves to without the linking note changing. A second index would read every note twice and need the same rules for saves, moves, unsaved edits, and other programs' changes.

The links therefore cover what search covers: a file over **Largest file to open (MB)**, a folder that can't be reached, and files past the index's memory limit have no links, and the graph says how many were left out, as the Search view does. Links count toward that memory limit. Nothing is written to disk.

### Backlinks

Under a note's text in the rich text view, a section titled **Linked from** lists the notes that link to it, one row per note: its name, its folder, and the line that holds the link, with a count when the note links more than once. Choosing a row opens that note at that line, as a search result does. Rows are in order of name, then path.

The section shows only when a note has backlinks, so most notes look as they do today. It is not part of the note: it is never saved, selected with the text, or found by Find. It updates after an edit in another tab. The raw view does not show it, since it shows the file and nothing else.

### The graph view

**Graph** shows the graph in the frame, where the document is, and the rail marks it, as it does for Settings. The open tabs stay as they were: Explorer goes back to them.

- **Nodes** are every Markdown note, including those with no links, and any other file a note links to. A file no note links to is left out.
- **Lines** join two files when either links to the other, once however many links there are.
- **Size** grows with a node's number of lines, and the open file's node takes the theme's action color.
- **Names** show on the larger nodes, and on more as the view zooms in. Pointing at a node shows its name and dims everything it is not joined to.
- **Moving around:** the wheel zooms, dragging the ground moves the view, and dragging a node moves it until the view closes. A button fits the graph to the frame.
- **Opening:** choosing a node opens its file in a tab, and the frame shows it.
- **Finding a note:** a field filters by name. Its matches are a list beside the graph, which the arrow keys move through and Enter opens.

The list is how the graph is used from the keyboard and with a screen reader, since a drawing gives neither anything to hold: with the field empty, it lists every node with its number of links.

The graph is drawn on a canvas, since one element per node stalls at a few thousand notes, and its layout runs in a worker, so the window stays usable. `d3-force` 3, under the ISC license and loaded only when the graph opens, places the nodes so that linked ones sit together. Writing the same calculation here was rejected: it would be more code to test and maintain, for the same result. The same workspace gives the same layout each time. With motion reduced, it appears already settled. A workspace too large to draw smoothly shows its most linked nodes and says how many were left out; that limit is a constant, set from a measurement when the view is built.

An empty graph says why: no notes in the workspace, or no links between them yet.

### Languages

The button's name, the section's title, the counts, the field, and every message go through the three dictionaries, as [Languages](languages.md) describes. File names are shown as they are.

### Stages

Each stage ships on its own:

1. **Wiki links kept.** Editing a block leaves its wiki links as written. Built.
2. **Link index and backlinks.**
3. **The graph view**, which enables the rail's button.
4. **Opening a wiki link.** The rich text view shows a wiki link to a file that exists as a link and opens it, as it does a Markdown link, with its text unchanged in the file. Until then it counts in the graph and the backlinks, yet clicking it does nothing.

### Tests

- **Wiki links kept.** Each form in [Links that count](#links-that-count), in a paragraph, a list item, and a table cell, survives an edit to its block.
- **Links.** Each row of that table and each thing that does not count; a name with spaces, accents, or a dot; each step of [Notes with the same name](#notes-with-the-same-name).
- **Index.** What links to a note after each of a save, a rename, a move, a delete, a new file that takes a name over, and an unsaved edit.
- **Backlinks.** No section without backlinks, one row for a note that links twice, a row opening at its line, and the section left out of the saved file and of Find.
- **Graph.** Which files are nodes, one line for two links, the same layout twice, the list's keys, the count of what was left out, and motion reduced.
- **End to end.** Open the graph, open a note from it, and follow a backlink.

## Out of scope

- Writing wiki links, completing a name as it is typed, and showing an embedded note's content.
- Updating the links to a note when it is renamed or moved.
- Creating a note from a link whose file does not exist.
- Links through tags or front matter values.
- A graph of only the open note's neighbors, colors by folder or tag, and a saved arrangement.
