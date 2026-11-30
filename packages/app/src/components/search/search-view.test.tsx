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
    isShownInExplorer: false,
    onShowInExplorer: vi.fn(),
    onExplorerResultsChange: vi.fn(),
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
  it("shows example queries while the field is empty, and not once something is typed", async () => {
    const user = userEvent.setup();
    renderView();

    expect(screen.getByText("modified:<7d")).toBeInTheDocument();
    expect(screen.getByText("Changed in the past 7 days")).toBeInTheDocument();

    await user.type(field(), "plan");
    expect(screen.queryByText("modified:<7d")).not.toBeInTheDocument();
  });

  it("hides the example queries while the Filters panel shows", async () => {
    const user = userEvent.setup();
    renderView();

    await user.click(screen.getByRole("button", { name: "Filters" }));
    expect(screen.queryByText("modified:<7d")).not.toBeInTheDocument();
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
      "plan.mdWork / notes22 matches",
      // A match's row shows its parts, then the whole line for assistive technology, with a space after the label.
      "Nameplan.mdName plan.md",
      "the plan is setthe plan is set",
      "todo.mdWork11 match",
      "Heading# PlanHeading # Plan",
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
});

describe("SearchView Show in Explorer", () => {
  const showInExplorer = () => screen.queryByRole("button", { name: "Show in Explorer" });

  it("is offered once there are results, and passes them on", async () => {
    const user = userEvent.setup();
    const { props } = renderView();
    expect(showInExplorer()).not.toBeInTheDocument();

    await user.type(field(), "plan{Enter}");
    await user.click(await screen.findByRole("button", { name: "Show in Explorer" }));

    expect(props.onShowInExplorer).toHaveBeenCalledWith(FILES);
  });

  it("isn't offered when nothing matches", async () => {
    const user = userEvent.setup();
    renderView({}, answerOf([]));

    await user.type(field(), "plan{Enter}");

    expect(await screen.findByText("No results")).toBeInTheDocument();
    expect(showInExplorer()).not.toBeInTheDocument();
  });

  it("passes the results on as they change only while the explorer shows them, and null once emptied", async () => {
    const user = userEvent.setup();
    const { props, rerenderWith } = renderView();
    await user.type(field(), "plan{Enter}");
    await screen.findByText("3 results in 2 files");
    expect(props.onExplorerResultsChange).not.toHaveBeenCalled();

    rerenderWith({ isShownInExplorer: true });
    expect(props.onExplorerResultsChange).toHaveBeenLastCalledWith(FILES);

    await user.clear(field());
    expect(props.onExplorerResultsChange).toHaveBeenLastCalledWith(null);
  });

  it("passes no files on for an invalid regular expression, so the explorer drops the last results", async () => {
    const user = userEvent.setup();
    const { props } = renderView(
      { isShownInExplorer: true },
      { problems: [], outcome: { kind: "invalid-regex" }, isTimedOut: false },
    );

    await user.type(field(), "(plan{Enter}");

    await waitFor(() => expect(props.onExplorerResultsChange).toHaveBeenLastCalledWith([]));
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

  it("marks the button while a filter is set and the panel is hidden", async () => {
    const user = userEvent.setup();
    renderView();
    expect(filtersButton()).not.toHaveAccessibleDescription();

    await user.type(field(), "notes size:<10kb");
    expect(filtersButton()).toHaveAccessibleDescription("A filter is set");

    await user.click(filtersButton());
    expect(filtersButton()).not.toHaveAccessibleDescription();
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
