import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentProps } from "react";
import { describe, expect, it, vi } from "vitest";

import type { FieldMatch, FileResult } from "../../domain/search/match";
import { DEFAULT_SEARCH_SORT } from "../../domain/search/sort-results";
import type { SearchAnswer } from "../../state/index-worker-port";
import { DEFAULT_SEARCH_TOGGLES, SearchView } from "./search-view";

type SearchViewProps = ComponentProps<typeof SearchView>;

const match = (field: string, line: number, text: string, from: number, to: number): FieldMatch => ({
  field,
  location: field === "name" ? null : { kind: "text", line, column: from + 1 },
  offset: from,
  length: to - from,
  isReplaceable: field !== "name",
  isWholeWord: true,
  preview: { text, from, to, isTrimmed: false },
});

const file = (path: string, matches: FieldMatch[]): FileResult => ({
  folderId: "w",
  path,
  size: 1,
  modifiedAt: 1,
  createdAt: null,
  isReadOnly: false,
  matches,
  score: 1,
});

const FILES = [
  file("notes/plan.md", [match("name", 0, "plan.md", 0, 4), match("content", 2, "the plan is set", 4, 8)]),
  file("todo.md", [match("heading", 1, "# Plan", 2, 6)]),
];

const answerOf = (files: FileResult[], extra: Partial<SearchAnswer> = {}): SearchAnswer => ({
  problems: [],
  pattern: null,
  outcome: {
    kind: "results",
    files,
    matchCount: files.reduce((total, result) => total + result.matches.length, 0),
    isTruncated: false,
  },
  isTimedOut: false,
  ...extra,
});

function renderView(overrides: Partial<SearchViewProps> = {}, answer: SearchAnswer = answerOf(FILES)) {
  const props: SearchViewProps = {
    search: {
      search: vi.fn(async () => answer),
      stopSearch: vi.fn(),
      refresh: vi.fn(),
      progress: null,
      counts: null,
      unreachableFolders: 0,
      isRestarting: false,
      version: 1,
    },
    folders: [{ id: "w", name: "Work" }],
    folderPaths: ["Work", "Work/notes", "Work/notes/drafts", "My Notes"],
    toggles: DEFAULT_SEARCH_TOGGLES,
    onTogglesChange: vi.fn(),
    sort: DEFAULT_SEARCH_SORT,
    onSortChange: vi.fn(),
    canTellCreated: true,
    maxOpenSizeMb: 10,
    closedFolders: 0,
    focusRequest: null,
    onFocusHandled: vi.fn(),
    onOpen: vi.fn(),
    onOpenFiles: vi.fn(),
    canReplace: true,
    onReplace: vi.fn(async () => []),
    ...overrides,
  };
  const rendered = render(<SearchView {...props} />);
  return {
    ...rendered,
    props,
    rerenderWith: (next: Partial<SearchViewProps>) => {
      Object.assign(props, next);
      rendered.rerender(<SearchView {...props} />);
    },
  };
}

const field = () => screen.getByRole("textbox", { name: "Search files" });
const results = () => screen.getByRole("tree", { name: "Results" });

describe("SearchView", () => {
  it("says in one line what is searched while the field is empty, and not once something is typed", async () => {
    const user = userEvent.setup();
    renderView();

    expect(screen.getByText(/^Search file contents/u)).toBeInTheDocument();

    await user.type(field(), "plan");
    expect(screen.queryByText(/^Search file contents/u)).not.toBeInTheDocument();
  });

  it("keeps the example queries in the syntax help, out of the results' place", () => {
    renderView();

    expect(screen.getByRole("button", { name: "Search syntax" })).toHaveAccessibleDescription(
      /modified:<7d\s*Changed in the past 7 days/u,
    );
  });

  it("searches once typing pauses, not at each key", async () => {
    const user = userEvent.setup();
    const { props } = renderView();

    await user.type(field(), "plan");

    await waitFor(() => expect(props.search.search).toHaveBeenCalledTimes(1));
    expect(props.search.search).toHaveBeenCalledWith({ text: "plan", ...DEFAULT_SEARCH_TOGGLES });
    expect(await screen.findByText("3 results in 2 files")).toBeInTheDocument();
  });

  it("groups the matches by file, with the field's label and the folder and path", async () => {
    const user = userEvent.setup();
    renderView();
    await user.type(field(), "plan{Enter}");

    const rows = await within(results()).findAllByRole("treeitem");
    expect(rows.map((row) => row.textContent)).toEqual([
      // With one workspace folder, a file's location leaves its name out.
      "plan.mdnotes22 matches",
      // A match's row shows its line, its parts, then the whole line for assistive technology, with a space after
      // the label. A name match has no line.
      "Nameplan.mdName plan.md",
      "2the plan is setthe plan is set",
      "todo.md11 match",
      "1Heading# PlanHeading # Plan",
    ]);
  });

  it("moves through the rows with the arrow keys, collapses a file, and opens a match with Enter", async () => {
    const user = userEvent.setup();
    const { props } = renderView();
    await user.type(field(), "plan{Enter}");
    await within(results()).findAllByRole("treeitem");

    await user.keyboard("{ArrowDown}{ArrowDown}{ArrowDown}{Enter}");
    expect(props.onOpen).toHaveBeenLastCalledWith(FILES[0], FILES[0]!.matches[1]);

    await user.keyboard("{ArrowLeft}{ArrowLeft}");
    expect(within(results()).getAllByRole("treeitem")).toHaveLength(3);
    await user.keyboard("{Enter}");
    expect(props.onOpen).toHaveBeenLastCalledWith(FILES[0], null);
  });

  it("collapses every file with Collapse All", async () => {
    const user = userEvent.setup();
    renderView();
    await user.type(field(), "plan{Enter}");
    await within(results()).findAllByRole("treeitem");

    await user.click(screen.getByRole("button", { name: "Collapse All" }));

    expect(within(results()).getAllByRole("treeitem", { expanded: false })).toHaveLength(2);
  });

  it("shows the files under their folders as a tree, and as a list again", async () => {
    const user = userEvent.setup();
    renderView();
    await user.type(field(), "plan{Enter}");
    await within(results()).findAllByRole("treeitem");

    await user.click(screen.getByRole("button", { name: "View as Tree" }));
    const rows = within(results()).getAllByRole("treeitem");
    expect(rows.map((row) => [row.textContent, row.getAttribute("aria-level")])).toEqual([
      ["notes", "1"],
      ["plan.md22 matches", "2"],
      ["Nameplan.mdName plan.md", "3"],
      ["2the plan is setthe plan is set", "3"],
      ["todo.md11 match", "1"],
      ["1Heading# PlanHeading # Plan", "2"],
    ]);

    await user.click(screen.getByRole("button", { name: "View as List" }));
    expect(within(results()).getAllByRole("treeitem")[0]).toHaveTextContent("plan.mdnotes22 matches");
  });

  it("dismisses the highlighted match and file with Delete, counting what is left", async () => {
    const user = userEvent.setup();
    renderView();
    await user.type(field(), "plan{Enter}");
    await within(results()).findAllByRole("treeitem");

    await user.keyboard("{ArrowDown}{ArrowDown}{ArrowDown}{Delete}");
    expect(
      within(results())
        .getAllByRole("treeitem")
        .map((row) => row.textContent),
    ).toEqual(["plan.mdnotes11 match", "Nameplan.mdName plan.md", "todo.md11 match", "1Heading# PlanHeading # Plan"]);
    expect(screen.getByText("2 results in 2 files")).toBeInTheDocument();
    // The row that took the dismissed one's place is highlighted, so Delete can go on.
    expect(within(results()).getByRole("treeitem", { selected: true })).toHaveTextContent("todo.md");

    await user.keyboard("{Delete}");
    expect(within(results()).getAllByRole("treeitem")).toHaveLength(2);
    expect(screen.getByText("1 result in 1 file")).toBeInTheDocument();
    expect(within(results()).getByRole("treeitem", { selected: true })).toHaveTextContent("Nameplan.md");

    // A file whose last match is dismissed leaves the results.
    await user.keyboard("{Delete}");
    expect(within(results()).queryAllByRole("treeitem")).toHaveLength(0);
    expect(screen.getByText("No results")).toBeInTheDocument();
  });

  it("highlights the next row still shown when a file's last match takes the file with it", async () => {
    const user = userEvent.setup();
    renderView();
    await user.type(field(), "plan{Enter}");
    await within(results()).findAllByRole("treeitem");

    await user.keyboard("{ArrowDown}{ArrowDown}{Delete}");
    expect(within(results()).getByRole("treeitem", { selected: true })).toHaveTextContent("the plan is set");

    await user.keyboard("{Delete}");
    expect(within(results()).getByRole("treeitem", { selected: true })).toHaveTextContent("todo.md");
  });

  it("brings what was dismissed back for a new query run with Enter before typing pauses", async () => {
    const user = userEvent.setup();
    renderView();
    await user.type(field(), "plan{Enter}");
    await within(results()).findAllByRole("treeitem");
    await user.keyboard("{ArrowDown}{Delete}");
    expect(screen.getByText("1 result in 1 file")).toBeInTheDocument();

    await user.click(field());
    await user.keyboard("s{Enter}");

    expect(await screen.findByText("3 results in 2 files")).toBeInTheDocument();
  });

  it("brings what was dismissed back for a new query the index's change runs before typing pauses", async () => {
    const user = userEvent.setup();
    const { props, rerenderWith } = renderView();
    await user.type(field(), "plan{Enter}");
    await within(results()).findAllByRole("treeitem");
    await user.keyboard("{ArrowDown}{Delete}");

    await user.click(field());
    await user.keyboard("s");
    rerenderWith({ search: { ...props.search, version: 2 } });
    await user.keyboard("{Enter}");

    expect(await screen.findByText("3 results in 2 files")).toBeInTheDocument();
  });

  it("dismisses a row with its X, without opening it", async () => {
    const user = userEvent.setup();
    const { props } = renderView();
    await user.type(field(), "plan{Enter}");
    const [first] = await within(results()).findAllByRole("treeitem");

    await user.click(within(first!).getByLabelText("Dismiss"));

    expect(props.onOpen).not.toHaveBeenCalled();
    expect(
      within(results())
        .getAllByRole("treeitem")
        .map((row) => row.textContent),
    ).toEqual(["todo.md11 match", "1Heading# PlanHeading # Plan"]);
  });

  it("leaves a folder in the tree in place on Delete", async () => {
    const user = userEvent.setup();
    renderView();
    await user.type(field(), "plan{Enter}");
    await within(results()).findAllByRole("treeitem");
    await user.click(screen.getByRole("button", { name: "View as Tree" }));

    await user.click(field());
    await user.keyboard("{ArrowDown}{Delete}");

    expect(within(results()).getAllByRole("treeitem")).toHaveLength(6);
  });

  it("keeps what was dismissed when the results are searched again in place, and not for a new query", async () => {
    const user = userEvent.setup();
    const { props, rerenderWith } = renderView();
    await user.type(field(), "plan{Enter}");
    await within(results()).findAllByRole("treeitem");
    await user.keyboard("{ArrowDown}{ArrowDown}{ArrowDown}{Delete}");

    // An edit above the dismissed match moves it to another line and offset; its line's text is the same.
    const moved = [
      file("notes/plan.md", [
        match("name", 0, "plan.md", 0, 4),
        match("content", 1, "a new plan", 6, 10),
        { ...match("content", 3, "the plan is set", 4, 8), offset: 30 },
      ]),
      FILES[1]!,
    ];
    vi.mocked(props.search.search).mockResolvedValue(answerOf(moved));
    rerenderWith({ search: { ...props.search, version: 2 } });

    expect(await screen.findByText("3 results in 2 files")).toBeInTheDocument();
    expect(within(results()).queryByText("the plan is set")).not.toBeInTheDocument();

    await user.type(field(), "s");
    expect(await screen.findByText("4 results in 2 files")).toBeInTheDocument();
  });

  it("searches again in place when the index changes", async () => {
    const user = userEvent.setup();
    const { props, rerenderWith } = renderView();
    await user.type(field(), "plan{Enter}");
    await waitFor(() => expect(props.search.search).toHaveBeenCalledTimes(1));

    rerenderWith({ search: { ...props.search, version: 2 } });

    await waitFor(() => expect(props.search.search).toHaveBeenCalledTimes(2));
  });

  it("says the query's mistakes and what limited the results below the field", async () => {
    const user = userEvent.setup();
    const answer = answerOf(FILES, {
      problems: [
        { kind: "unknown-key", key: "colr" },
        { kind: "unreadable-value", key: "modified" },
      ],
      isTimedOut: true,
    });
    renderView({ canTellCreated: false }, answer);

    await user.type(field(), "colr:red modified:soon created:<1y{Enter}");

    expect(await screen.findByText("colr: isn't a filter. Searching it as text.")).toBeInTheDocument();
    expect(
      screen.getByText("modified: takes today, a number of days such as <7d, or a date such as 2026-03."),
    ).toBeInTheDocument();
    expect(screen.getByText("The browser doesn't show when files were created.")).toBeInTheDocument();
    expect(screen.getByText("This regular expression took too long. Try a simpler one.")).toBeInTheDocument();
  });

  it("says when the results stop at the limit, and when a regular expression is invalid", async () => {
    const user = userEvent.setup();
    const truncated = answerOf(FILES);
    if (truncated.outcome.kind === "results") {
      truncated.outcome.isTruncated = true;
    }
    const { props } = renderView({}, truncated);
    await user.type(field(), "plan{Enter}");
    expect(
      await screen.findByText("Showing the first 10,000 results. Narrow the search to see the rest."),
    ).toBeInTheDocument();

    vi.mocked(props.search.search).mockResolvedValue({
      problems: [],
      pattern: "(",
      outcome: { kind: "invalid-regex" },
      isTimedOut: false,
    });
    await user.type(field(), "({Enter}");
    expect(await screen.findByText("Invalid regex")).toBeInTheDocument();
    expect(field()).toHaveAttribute("aria-invalid", "true");
  });

  it("counts what the index skipped, and says when it is building", () => {
    renderView({
      search: {
        search: vi.fn(async () => null),
        stopSearch: vi.fn(),
        refresh: vi.fn(),
        progress: { done: 1204, total: 5000 },
        counts: {
          files: 3,
          skipped: { "too-large": 2, binary: 1, "no-reader": 0, unreadable: 0, "over-memory": 0 },
          textBytes: 0,
        },
        unreachableFolders: 1,
        isRestarting: false,
        version: 1,
      },
    });

    expect(screen.getByText("Indexing 1,204 of 5,000 files…")).toBeInTheDocument();
    expect(
      screen.getByText(
        "2 files over the 10 MB limit, 1 file that isn't text, and 1 folder that can't be reached weren't searched.",
      ),
    ).toBeInTheDocument();
  });

  it("counts a folder that isn't open, and a file that couldn't be read, and words one item as one", () => {
    const search = (unreadable: number) => ({
      search: vi.fn(async () => null),
      stopSearch: vi.fn(),
      refresh: vi.fn(),
      progress: null,
      counts: {
        files: 3,
        skipped: { "too-large": 0, binary: 0, "no-reader": 0, unreadable, "over-memory": 0 },
        textBytes: 0,
      },
      unreachableFolders: 0,
      isRestarting: false,
      version: 1,
    });
    const { rerenderWith } = renderView({ search: search(0), closedFolders: 1 });
    expect(screen.getByText("1 folder that can't be reached wasn't searched.")).toBeInTheDocument();

    rerenderWith({ search: search(2), closedFolders: 0 });
    expect(screen.getByText("2 files that couldn't be read weren't searched.")).toBeInTheDocument();
  });

  it("reports a focus request as handled, so it isn't taken again", () => {
    const { props } = renderView({ focusRequest: { serial: 1, text: "plan" } });
    expect(field()).toHaveValue("plan");
    expect(props.onFocusHandled).toHaveBeenCalledTimes(1);
  });

  it("keeps focus on the tree when a row is clicked", async () => {
    const user = userEvent.setup();
    renderView();
    await user.type(field(), "plan{Enter}");
    const [row] = await screen.findAllByRole("treeitem");
    await user.click(row!);
    expect(results()).toHaveFocus();
  });

  it("selects rows with Ctrl+click without opening them, and opens each of their files once with Enter", async () => {
    const user = userEvent.setup();
    const { props } = renderView();
    await user.type(field(), "plan{Enter}");
    await within(results()).findAllByRole("treeitem");
    const rows = () => within(results()).getAllByRole("treeitem");

    await user.click(rows()[2]!);
    expect(props.onOpen).toHaveBeenCalledTimes(1);
    await user.keyboard("{Control>}");
    await user.click(rows()[4]!);
    await user.click(rows()[1]!);
    await user.keyboard("{/Control}");

    expect(props.onOpen).toHaveBeenCalledTimes(1);
    expect(rows().map((row) => row.getAttribute("aria-selected"))).toEqual(["false", "true", "true", "false", "true"]);
    await user.keyboard("{Enter}");
    // The two matches in plan.md open it once, and the files open in the order the results show.
    expect(props.onOpenFiles).toHaveBeenCalledExactlyOnceWith([FILES[0], FILES[1]]);
  });

  it("selects the rows from the last one clicked to a Shift+clicked one, and a Ctrl+click takes one out", async () => {
    const user = userEvent.setup();
    const { props } = renderView();
    await user.type(field(), "plan{Enter}");
    await within(results()).findAllByRole("treeitem");
    const rows = () => within(results()).getAllByRole("treeitem");

    await user.click(rows()[1]!);
    await user.keyboard("{Shift>}");
    await user.click(rows()[4]!);
    await user.keyboard("{/Shift}");
    expect(rows().map((row) => row.getAttribute("aria-selected"))).toEqual(["false", "true", "true", "true", "true"]);
    expect(results()).toHaveFocus();

    await user.keyboard("{Control>}");
    await user.click(rows()[3]!);
    await user.click(rows()[4]!);
    await user.keyboard("{/Control}");
    await user.keyboard("{Enter}");
    expect(props.onOpenFiles).toHaveBeenCalledExactlyOnceWith([FILES[0]]);
  });

  it("opens one selected row as choosing it does, and leaves the selection once the keys move", async () => {
    const user = userEvent.setup();
    const { props } = renderView();
    await user.type(field(), "plan{Enter}");
    await within(results()).findAllByRole("treeitem");
    const rows = () => within(results()).getAllByRole("treeitem");

    await user.keyboard("{Control>}");
    await user.click(rows()[2]!);
    await user.keyboard("{/Control}");
    await user.keyboard("{Enter}");
    expect(props.onOpen).toHaveBeenLastCalledWith(FILES[0], FILES[0]!.matches[1]);

    await user.keyboard("{Control>}");
    await user.click(rows()[4]!);
    await user.keyboard("{/Control}{ArrowUp}");
    expect(within(results()).getAllByRole("treeitem", { selected: true })).toHaveLength(1);
    await user.keyboard("{Enter}");
    expect(props.onOpen).toHaveBeenLastCalledWith(FILES[1], null);
    expect(props.onOpenFiles).not.toHaveBeenCalled();
  });

  it("leaves a dismissed row out of the selection, so Enter then chooses the highlighted row", async () => {
    const user = userEvent.setup();
    const { props } = renderView();
    await user.type(field(), "plan{Enter}");
    await within(results()).findAllByRole("treeitem");
    const rows = () => within(results()).getAllByRole("treeitem");

    await user.keyboard("{Control>}");
    await user.click(rows()[4]!);
    await user.keyboard("{/Control}{Delete}");
    // todo.md left with its only match, so the last row still shown takes the highlight.
    expect(within(results()).getByRole("treeitem", { selected: true })).toHaveTextContent("the plan is set");
    await user.keyboard("{Enter}");
    expect(props.onOpen).toHaveBeenLastCalledWith(FILES[0], FILES[0]!.matches[1]);
    expect(props.onOpenFiles).not.toHaveBeenCalled();
  });

  it("opens the selected files in the order the tree shows them, folders first", async () => {
    const user = userEvent.setup();
    const { props } = renderView({}, answerOf([FILES[1]!, FILES[0]!]));
    await user.type(field(), "plan{Enter}");
    await within(results()).findAllByRole("treeitem");
    await user.click(screen.getByRole("button", { name: "View as Tree" }));
    const rows = () => within(results()).getAllByRole("treeitem");
    expect(rows()[0]).toHaveTextContent(/^notes/u);

    await user.click(rows()[0]!);
    await user.keyboard("{Control>}");
    await user.click(rows()[0]!);
    await user.keyboard("{/Control}");
    await user.click(within(results()).getByRole("treeitem", { name: /^todo\.md/u }));
    await user.keyboard("{Control>}");
    await user.click(within(results()).getByRole("treeitem", { name: /^Name plan\.md/u }));
    await user.keyboard("{/Control}{Enter}");
    expect(props.onOpenFiles).toHaveBeenCalledExactlyOnceWith([FILES[0], FILES[1]]);
  });

  it("offers Created among the sorts only where the host reports it", async () => {
    const user = userEvent.setup();
    const { props, rerenderWith } = renderView();
    await user.type(field(), "plan{Enter}");

    await user.click(await screen.findByRole("button", { name: "Sort: Relevance" }));
    expect(screen.getByRole("menuitemradio", { name: "Created" })).toBeInTheDocument();
    await user.click(screen.getByRole("menuitemradio", { name: "Name" }));
    expect(props.onSortChange).toHaveBeenCalledWith({ key: "name", isReversed: false });

    rerenderWith({ canTellCreated: false });
    await user.click(screen.getByRole("button", { name: "Sort: Relevance" }));
    expect(screen.queryByRole("menuitemradio", { name: "Created" })).not.toBeInTheDocument();
  });

  it("reverses the order with its own toggle, leaving the menu to the keys", async () => {
    const user = userEvent.setup();
    const { props } = renderView();
    await user.type(field(), "plan{Enter}");

    const reverse = await screen.findByRole("button", { name: "Reverse order" });
    expect(reverse).toHaveAttribute("aria-pressed", "false");
    await user.click(reverse);
    expect(props.onSortChange).toHaveBeenCalledWith({ key: "relevance", isReversed: true });

    await user.click(screen.getByRole("button", { name: "Sort: Relevance" }));
    expect(screen.queryByRole("menuitemcheckbox")).not.toBeInTheDocument();
  });
});

describe("SearchView Filters panel", () => {
  const filtersButton = () => screen.getByRole("button", { name: "Filters" });
  const openFilters = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(filtersButton());
    return screen.getByRole("group", { name: "Folders" });
  };

  it("writes the folders chosen into the field, and clears them when that text is deleted", async () => {
    const user = userEvent.setup();
    const { props } = renderView();
    await user.type(field(), "plan");
    const folders = await openFilters(user);

    await user.click(within(folders).getByRole("checkbox", { name: "Work / notes" }));
    await user.click(within(folders).getByRole("checkbox", { name: "My Notes" }));

    expect(field()).toHaveValue('plan in:Work/notes,"My Notes"');
    await waitFor(() =>
      expect(props.search.search).toHaveBeenLastCalledWith({
        text: 'plan in:Work/notes,"My Notes"',
        ...DEFAULT_SEARCH_TOGGLES,
      }),
    );

    await user.clear(field());
    await user.type(field(), "plan");
    expect(within(folders).getByRole("checkbox", { name: "Work / notes" })).not.toBeChecked();
  });

  it("matches folders as the go-to picker matches paths", async () => {
    const user = userEvent.setup();
    renderView();
    const folders = await openFilters(user);

    await user.type(within(folders).getByRole("textbox", { name: "Filter folders" }), "drafts");

    expect(
      within(folders)
        .getAllByRole("checkbox")
        .map((box) => box.getAttribute("aria-label") ?? box.closest("label")?.textContent),
    ).toEqual(["Work / notes / drafts"]);
  });

  it("shows what the field says, so a typed filter checks its box", async () => {
    const user = userEvent.setup();
    renderView();
    await user.type(field(), "type:csv in:work");
    await openFilters(user);

    expect(screen.getByRole("checkbox", { name: "CSV" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Markdown" })).not.toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Work" })).toBeChecked();
  });

  it("reads a type typed with a dot or in capitals, and removes it with its box", async () => {
    const user = userEvent.setup();
    renderView();
    await user.type(field(), "plan type:.CSV");
    await openFilters(user);

    expect(screen.getByRole("checkbox", { name: "CSV" })).toBeChecked();
    await user.click(screen.getByRole("checkbox", { name: "CSV" }));
    expect(field()).toHaveValue("plan");
  });

  it("sets the type by kind name, and removes the filter with its last box", async () => {
    const user = userEvent.setup();
    renderView();
    await user.type(field(), "plan");
    await openFilters(user);

    await user.click(screen.getByRole("checkbox", { name: "Markdown" }));
    expect(field()).toHaveValue("plan type:markdown");
    await user.click(screen.getByRole("checkbox", { name: "Markdown" }));
    expect(field()).toHaveValue("plan");
  });

  it("sets Modified to a range or after a date, and shows a typed value it has no choice for", async () => {
    const user = userEvent.setup();
    renderView();
    await openFilters(user);
    const modified = screen.getByRole("combobox", { name: "Modified" });

    await user.selectOptions(modified, "Past 7 days");
    expect(field()).toHaveValue("modified:<7d");

    await user.selectOptions(modified, "After a date");
    expect((field() as HTMLInputElement).value).toMatch(/^modified:>\d{4}-\d{2}-\d{2}$/u);
    expect(screen.getByLabelText("Modified after")).toBeInTheDocument();

    await user.clear(field());
    await user.type(field(), "modified:2026-03");
    expect(screen.getByRole("combobox", { name: "Modified" })).toHaveDisplayValue("2026-03");

    await user.selectOptions(screen.getByRole("combobox", { name: "Modified" }), "Any time");
    expect(field()).toHaveValue("");
  });

  it("sets Size from a bound, a number, and a unit", async () => {
    const user = userEvent.setup();
    renderView();
    await openFilters(user);

    await user.selectOptions(screen.getByRole("combobox", { name: "Size" }), "Larger than");
    expect(field()).toHaveValue("size:>1mb");

    const amount = screen.getByRole("spinbutton", { name: "Size" });
    await user.clear(amount);
    await user.type(amount, "25");
    await user.selectOptions(screen.getByRole("combobox", { name: "Unit" }), "KB");
    expect(field()).toHaveValue("size:>25kb");
  });

  it("offers Created only where the host reports it", async () => {
    const user = userEvent.setup();
    const { rerenderWith } = renderView();
    await openFilters(user);
    expect(screen.getByRole("combobox", { name: "Created" })).toBeInTheDocument();

    rerenderWith({ canTellCreated: false });
    expect(screen.queryByRole("combobox", { name: "Created" })).not.toBeInTheDocument();
  });

  it("counts the panel's filters the field sets on the button, while the panel shows too", async () => {
    const user = userEvent.setup();
    renderView();
    expect(filtersButton()).toHaveAccessibleDescription("Filters");

    await user.type(field(), "notes size:<10kb");
    expect(filtersButton()).toHaveAccessibleDescription("Filters 1 filter set");

    await user.type(field(), " type:csv");
    await user.click(filtersButton());
    expect(filtersButton()).toHaveAccessibleDescription("Filters 2 filters set");
  });

  it("closes on Escape, returning focus to its button, and on a press outside it and the field", async () => {
    const user = userEvent.setup();
    renderView();

    await openFilters(user);
    await user.click(field());
    expect(screen.getByRole("group", { name: "Folders" })).toBeInTheDocument();

    await user.click(screen.getByRole("textbox", { name: "Filter folders" }));
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("group", { name: "Folders" })).not.toBeInTheDocument();
    expect(filtersButton()).toHaveFocus();

    await openFilters(user);
    await user.click(screen.getByRole("button", { name: "Refresh" }));
    expect(screen.queryByRole("group", { name: "Folders" })).not.toBeInTheDocument();
  });

  it("closes on Escape in the field, keeping focus there", async () => {
    const user = userEvent.setup();
    renderView();

    await openFilters(user);
    await user.click(field());
    await user.keyboard("{Escape}");

    expect(screen.queryByRole("group", { name: "Folders" })).not.toBeInTheDocument();
    expect(field()).toHaveFocus();
  });

  it("sets in: to the folder Find in Folder names, keeping the rest of the query", async () => {
    const user = userEvent.setup();
    const { rerenderWith } = renderView();
    await user.type(field(), "plan in:Work");

    rerenderWith({ focusRequest: { serial: 1, text: null, folder: "My Notes/drafts" } });

    expect(field()).toHaveValue('plan in:"My Notes/drafts"');
    expect(field()).toHaveFocus();
  });
});

describe("SearchView replacing", () => {
  const replaceField = () => screen.getByRole("textbox", { name: "Replace with" });
  const replaceAllButton = () => screen.getByRole("button", { name: "Replace All" });

  it("shows each match struck through with what it becomes while the replace row shows", async () => {
    const user = userEvent.setup();
    renderView();
    await user.type(field(), "plan{Enter}");
    await within(results()).findAllByRole("treeitem");

    await user.click(screen.getByRole("button", { name: "Show replace" }));
    await user.type(replaceField(), "idea");

    const rows = within(results()).getAllByRole("treeitem");
    expect(rows.map((row) => row.textContent)).toContain(
      "2the planidea is setthe plan is set, replacing plan with idea",
    );
    // A name match can't be replaced, so it keeps its highlight.
    expect(rows.map((row) => row.textContent)).toContain("Nameplan.mdName plan.md");

    await user.click(screen.getByRole("button", { name: "Hide replace" }));
    expect(screen.queryByRole("textbox", { name: "Replace with" })).not.toBeInTheDocument();
    expect(within(results()).queryByText("idea")).not.toBeInTheDocument();
  });

  it("replaces in the shown files, then shows why each file left as it was stayed", async () => {
    const user = userEvent.setup();
    const onReplace = vi.fn(async (files: FileResult[]) => [{ file: files[1]!, reason: "Has unsaved changes" }]);
    renderView({ onReplace });
    await user.type(field(), "plan{Enter}");
    await within(results()).findAllByRole("treeitem");
    await user.click(screen.getByRole("button", { name: "Show replace" }));
    await user.type(replaceField(), "idea");

    await user.click(replaceAllButton());

    expect(onReplace).toHaveBeenCalledWith(FILES, {
      replacement: "idea",
      pattern: null,
      isMatchCase: false,
      isWholeWord: false,
    });
    const todo = await within(results()).findByRole("treeitem", { name: /todo\.md/u });
    expect(todo).toHaveTextContent("Has unsaved changes");
  });

  it("offers no Replace All while a changed query is still to be searched", async () => {
    const user = userEvent.setup();
    renderView();
    await user.type(field(), "plan{Enter}");
    await within(results()).findAllByRole("treeitem");
    await user.click(screen.getByRole("button", { name: "Show replace" }));
    expect(replaceAllButton()).toBeEnabled();

    // The old results still show, but they aren't for the query in the field.
    await user.type(field(), " in:notes");
    expect(replaceAllButton()).toBeDisabled();
    await waitFor(() => expect(replaceAllButton()).toBeEnabled());
  });

  it("offers no Replace All when the search after a toggle changed fails, keeping older results", async () => {
    const user = userEvent.setup();
    const { props, rerenderWith } = renderView();
    await user.type(field(), "plan{Enter}");
    await within(results()).findAllByRole("treeitem");
    await user.click(screen.getByRole("button", { name: "Show replace" }));
    expect(replaceAllButton()).toBeEnabled();

    vi.mocked(props.search.search).mockResolvedValue(null);
    rerenderWith({ toggles: { ...DEFAULT_SEARCH_TOGGLES, isRegex: true } });

    await waitFor(() => expect(props.search.search).toHaveBeenCalledTimes(2));
    expect(within(results()).getAllByRole("treeitem").length).toBeGreaterThan(0);
    expect(replaceAllButton()).toBeDisabled();
  });

  it("drops a replace's reasons when the query changed while it ran", async () => {
    const user = userEvent.setup();
    let finish: (skips: { file: FileResult; reason: string }[]) => void = () => {};
    const onReplace = vi.fn(
      (files: FileResult[]) =>
        new Promise<{ file: FileResult; reason: string }[]>((resolve) => {
          finish = () => resolve([{ file: files[1]!, reason: "Has unsaved changes" }]);
        }),
    );
    renderView({ onReplace });
    await user.type(field(), "plan{Enter}");
    await within(results()).findAllByRole("treeitem");
    await user.click(screen.getByRole("button", { name: "Show replace" }));
    await user.click(replaceAllButton());

    await user.type(field(), "s{Enter}");
    finish([]);

    await waitFor(() => expect(replaceAllButton()).toBeEnabled());
    expect(screen.queryByText("Has unsaved changes")).not.toBeInTheDocument();
  });

  it("opens with the replace row when Replace in Files asks", () => {
    renderView({ focusRequest: { serial: 1, text: null, isReplace: true } });
    expect(replaceField()).toBeInTheDocument();
  });

  it("says replacing isn't available for folders opened in the fallback mode, and offers no Replace All", async () => {
    const user = userEvent.setup();
    renderView({ canReplace: false });
    await user.click(screen.getByRole("button", { name: "Show replace" }));

    expect(screen.getByText("Replacing in files isn't available for folders opened this way.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Replace All" })).not.toBeInTheDocument();
  });
});
