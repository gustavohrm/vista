import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
  type UIEvent,
} from "react";

import { joinFilterValues, setFilterText } from "../../domain/search/filter-text";
import { MAX_RESULT_MATCHES, type FieldMatch, type FileResult, type SearchFolder } from "../../domain/search/match";
import { parseQuery, type QueryProblem } from "../../domain/search/query";
import type { IndexCounts } from "../../domain/search/search-index";
import { sortResults, type SearchSort, type SearchSortKey } from "../../domain/search/sort-results";
import { t, useLocale } from "../../i18n";
import type { SearchAnswer } from "../../state/index-worker-port";
import type { WorkspaceSearch } from "../../state/use-workspace-search";
import { Tooltip } from "../feedback/tooltip";
import { FileIcon } from "../layout/file-icon";
import { Menu, MENU_SEPARATOR, type MenuEntry } from "../menu/menu";
import { hasPanelFilter, SearchFilters } from "./search-filters";

/** How long typing pauses before the query runs; Enter runs it at once. */
export const SEARCH_DELAY_MS = 250;
/** Each row's height; the list draws only the rows on screen, so every row has the same one. */
const ROW_PX = 22;
/** Rows drawn above and below the visible ones, so a fast scroll doesn't show a gap. */
const OVERSCAN_ROWS = 10;
/** Rows drawn before the list has been measured, as in a test environment that has no layout. */
const UNMEASURED_ROWS = 50;
const MENU_GAP_PX = 4;
const NO_FIELD_NAMES: ReadonlySet<string> = new Set();

/** The toggles beside the field, which are kept while the app runs. */
export interface SearchToggles {
  isRegex: boolean;
  isMatchCase: boolean;
  isWholeWord: boolean;
}

export const DEFAULT_SEARCH_TOGGLES: SearchToggles = { isRegex: false, isMatchCase: false, isWholeWord: false };

/**
 * A request to put focus in the field, as Find in Files makes, with the text to search when it
 * brings one, or the folder to set `in:` to, as Find in Folder makes.
 */
export interface SearchFocusRequest {
  serial: number;
  text: string | null;
  /** A folder as an `in:` value names it, as `Work` or `Work/notes`. */
  folder?: string;
}

type Row =
  | { kind: "file"; id: string; file: FileResult; isCollapsed: boolean }
  | { kind: "match"; id: string; file: FileResult; match: FieldMatch; fileId: string };

interface SearchViewProps {
  search: Pick<
    WorkspaceSearch,
    "search" | "stopSearch" | "refresh" | "progress" | "counts" | "unreachableFolders" | "isRestarting" | "version"
  >;
  /** The workspace's folders, for each file's location. */
  folders: readonly SearchFolder[];
  /** The workspace's folders and their subfolders, as `Work` and `Work/notes`, which the Filters panel lists. */
  folderPaths: readonly string[];
  toggles: SearchToggles;
  onTogglesChange: (toggles: SearchToggles) => void;
  sort: SearchSort;
  onSortChange: (sort: SearchSort) => void;
  /** Whether the host reports when files were created; the browser doesn't. */
  canTellCreated: boolean;
  /** The **Largest file to open (MB)** setting, which the footer names. */
  maxOpenSizeMb: number;
  /** Workspace folders not open now, such as one that needs access again on the web, which the footer counts. */
  closedFolders: number;
  focusRequest: SearchFocusRequest | null;
  /** Called once the field has taken a focus request, so a later mount doesn't take it again. */
  onFocusHandled: () => void;
  /** Opens a file at a match, or in its default view when `match` is null or has no place in the file. */
  onOpen: (file: FileResult, match: FieldMatch | null) => void;
  /** Whether the explorer's tree is filtered to the results, which then follow the query. */
  isShownInExplorer: boolean;
  /** Filters the explorer's tree to the results and goes to it, from **Show in Explorer**. */
  onShowInExplorer: (files: readonly FileResult[]) => void;
  /**
   * Gives the explorer's filtered tree the results as they change, without leaving the view; null once
   * the query is emptied, which shows the whole tree again.
   */
  onExplorerResultsChange: (files: readonly FileResult[] | null) => void;
}

/**
 * The Search view, as `docs/specs/search.md`, "The Search view", describes: the field and its
 * toggles, the hints that say a query's mistakes, a summary with the Sort control, the results
 * grouped by file, and a footer that counts what the index skipped. The query runs as typing
 * pauses, and again in place each time the index changes, so the results follow a save.
 *
 * @param props - SearchView properties.
 * @returns The view's content, for the explorer's column.
 */
export function SearchView({
  search,
  folders,
  folderPaths,
  toggles,
  onTogglesChange,
  sort,
  onSortChange,
  canTellCreated,
  maxOpenSizeMb,
  closedFolders,
  focusRequest,
  onFocusHandled,
  onOpen,
  isShownInExplorer,
  onShowInExplorer,
  onExplorerResultsChange,
}: SearchViewProps) {
  const locale = useLocale();
  const [text, setText] = useState("");
  const [answer, setAnswer] = useState<SearchAnswer | null>(null);
  const [isSearching, setIsSearching] = useState(false);
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(() => new Set());
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const [isFiltersShown, setIsFiltersShown] = useState(false);
  const filtersId = useId();
  const fieldRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const searchRef = useRef(search.search);
  searchRef.current = search.search;
  const stopRef = useRef(search.stopSearch);
  stopRef.current = search.stopSearch;
  const runIdRef = useRef(0);
  const run = useCallback(async (query: string, options: SearchToggles) => {
    runIdRef.current += 1;
    const id = runIdRef.current;
    if (query.trim() === "") {
      stopRef.current();
      setAnswer(null);
      setIsSearching(false);
      return;
    }
    setIsSearching(true);
    const result = await searchRef.current({ text: query, ...options });
    if (id !== runIdRef.current) {
      return;
    }
    setIsSearching(false);
    if (result !== null) {
      setAnswer(result);
    }
  }, []);

  const textRef = useRef(text);
  textRef.current = text;
  const togglesRef = useRef(toggles);
  togglesRef.current = toggles;

  // Typing searches once it pauses; a new query starts with every file open.
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const searchSoon = (query: string) => {
    clearTimeout(typingTimerRef.current);
    typingTimerRef.current = setTimeout(() => {
      setCollapsed(new Set());
      void run(query, togglesRef.current);
    }, SEARCH_DELAY_MS);
  };
  const searchNow = () => {
    clearTimeout(typingTimerRef.current);
    void run(textRef.current, togglesRef.current);
  };
  useEffect(() => () => clearTimeout(typingTimerRef.current), []);

  // A toggle, or a change to the index, searches again at once, keeping the rows the user collapsed.
  const { isRegex, isMatchCase, isWholeWord } = toggles;
  useEffect(() => {
    if (textRef.current.trim() !== "") {
      void run(textRef.current, { isRegex, isMatchCase, isWholeWord });
    }
  }, [isMatchCase, isRegex, isWholeWord, run, search.version]);

  // Find in Files puts focus in the field, with the editor's selection as the query when it brings one.
  const serial = focusRequest?.serial;
  const onFocusHandledRef = useRef(onFocusHandled);
  onFocusHandledRef.current = onFocusHandled;
  const requestedText = focusRequest?.text ?? null;
  const requestedFolder = focusRequest?.folder;
  useEffect(() => {
    if (serial === undefined) {
      return;
    }
    const next =
      requestedFolder === undefined
        ? requestedText
        : setFilterText(textRef.current, "in", joinFilterValues([requestedFolder]));
    if (next !== null && next !== textRef.current) {
      setText(next);
      clearTimeout(typingTimerRef.current);
      setCollapsed(new Set());
      void run(next, togglesRef.current);
    }
    fieldRef.current?.focus();
    fieldRef.current?.select();
    onFocusHandledRef.current();
  }, [serial, requestedText, requestedFolder, run]);

  const results = answer?.outcome.kind === "results" ? answer.outcome : null;
  const files = useMemo(() => sortResults(results?.files ?? [], sort), [results, sort]);
  const rows = useMemo(() => buildRows(files, collapsed), [files, collapsed]);
  const highlightedIndex = rows.findIndex((row) => row.id === highlightedId);

  const isCreatedAsked = useMemo(() => {
    if (canTellCreated || !/created:/i.test(text)) {
      return false;
    }
    // Whether the query has a `created:` filter doesn't depend on the time, so any time does.
    const query = parseQuery(text, { isRegex, fieldNames: NO_FIELD_NAMES, now: new Date(0) });
    return query.filters.some((filter) => filter.key === "created");
  }, [canTellCreated, isRegex, text]);

  const isEmpty = text.trim() === "";
  const hints = isEmpty ? [] : describeHints(answer, isCreatedAsked);
  const summary = isEmpty ? null : describeSummary(results, isSearching);
  const footer = describeFooter(search, closedFolders, maxOpenSizeMb, locale);

  const isFilterMarked = !isFiltersShown && hasPanelFilter(text);

  // While the explorer shows the results, it follows them, and an emptied query shows the whole tree.
  const onExplorerResultsChangeRef = useRef(onExplorerResultsChange);
  onExplorerResultsChangeRef.current = onExplorerResultsChange;
  useEffect(() => {
    if (!isShownInExplorer) {
      return;
    }
    if (isEmpty) {
      onExplorerResultsChangeRef.current(null);
    } else if (results !== null) {
      onExplorerResultsChangeRef.current(results.files);
    } else if (answer?.outcome.kind === "invalid-regex") {
      // Nothing is searched, so the tree holds no results rather than the last query's.
      onExplorerResultsChangeRef.current([]);
    }
  }, [answer, isEmpty, isShownInExplorer, results]);

  const toggle = (name: keyof SearchToggles) => onTogglesChange({ ...toggles, [name]: !toggles[name] });

  const toggleCollapsed = (fileId: string) =>
    setCollapsed((previous) => {
      const next = new Set(previous);
      if (!next.delete(fileId)) {
        next.add(fileId);
      }
      return next;
    });

  const openRow = (row: Row) => onOpen(row.file, row.kind === "match" ? row.match : null);

  const highlight = (index: number) => {
    const row = rows[index];
    if (!row) {
      return;
    }
    setHighlightedId(row.id);
    const list = listRef.current;
    if (list) {
      const top = index * ROW_PX;
      if (top < list.scrollTop) {
        list.scrollTop = top;
      } else if (top + ROW_PX > list.scrollTop + list.clientHeight) {
        list.scrollTop = top + ROW_PX - list.clientHeight;
      }
    }
  };

  const handleFieldKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
      searchNow();
    } else if (event.key === "ArrowDown" && rows.length > 0) {
      event.preventDefault();
      listRef.current?.focus();
      highlight(Math.max(highlightedIndex, 0));
    }
  };

  const handleListKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const row = rows[highlightedIndex];
    switch (event.key) {
      case "ArrowDown":
        highlight(Math.min(highlightedIndex + 1, rows.length - 1));
        break;
      case "ArrowUp":
        if (highlightedIndex <= 0) {
          fieldRef.current?.focus();
        } else {
          highlight(highlightedIndex - 1);
        }
        break;
      case "Home":
        highlight(0);
        break;
      case "End":
        highlight(rows.length - 1);
        break;
      case "ArrowLeft":
        if (row?.kind === "file" && !row.isCollapsed) {
          toggleCollapsed(row.id);
        } else if (row?.kind === "match") {
          highlight(rows.findIndex((candidate) => candidate.id === row.fileId));
        }
        break;
      case "ArrowRight":
        if (row?.kind === "file") {
          if (row.isCollapsed) {
            toggleCollapsed(row.id);
          } else {
            highlight(highlightedIndex + 1);
          }
        }
        break;
      case "Enter":
        if (row) {
          openRow(row);
        }
        break;
      default:
        return;
    }
    event.preventDefault();
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex h-9 flex-none items-center justify-between gap-2 pr-3.5 pl-[7px]">
        <span className="text-text-muted min-w-0 truncate text-xs font-semibold">{t("search.label")}</span>
        <div className="flex flex-none items-center">
          <ViewButton label={t("search.refresh")} onClick={search.refresh}>
            <i className="ic-refresh-cw" aria-hidden="true" />
          </ViewButton>
          <ViewButton label={t("sidebar.collapseAll")} onClick={() => setCollapsed(new Set(files.map(fileIdOf)))}>
            <i className="ic-chevrons-down-up" aria-hidden="true" />
          </ViewButton>
        </div>
      </div>

      {/* Held to part of the column, the Filters panel scrolling inside it, so the results stay in view. */}
      <search className="flex max-h-[60%] min-h-0 flex-none flex-col gap-1 px-2 pb-1" aria-label={t("search.label")}>
        <div className={FIELD_CLASS}>
          <input
            ref={fieldRef}
            type="text"
            aria-label={t("search.field")}
            aria-invalid={answer?.outcome.kind === "invalid-regex" || undefined}
            placeholder={t("search.label")}
            value={text}
            onChange={(event) => {
              setText(event.target.value);
              searchSoon(event.target.value);
            }}
            onKeyDown={handleFieldKeyDown}
            className="ipt min-w-0 flex-1 text-[13px]"
          />
          <ToggleButton
            label={t("findBar.matchCase")}
            pressed={isMatchCase}
            onClick={() => toggle("isMatchCase")}
            icon={<i className="ic-case-sensitive" aria-hidden="true" />}
          />
          <ToggleButton
            label={t("findBar.matchWholeWord")}
            pressed={isWholeWord}
            onClick={() => toggle("isWholeWord")}
            icon={<i className="ic-whole-word" aria-hidden="true" />}
          />
          <ToggleButton
            label={t("findBar.useRegex")}
            pressed={isRegex}
            onClick={() => toggle("isRegex")}
            icon={<i className="ic-regex" aria-hidden="true" />}
          />
        </div>
        <div className="flex items-center">
          <button
            type="button"
            aria-expanded={isFiltersShown}
            aria-controls={isFiltersShown ? filtersId : undefined}
            aria-describedby={isFilterMarked ? `${filtersId}-set` : undefined}
            onClick={() => setIsFiltersShown((shown) => !shown)}
            className="text-text-muted hover:bg-hover hover:text-text relative flex h-6 items-center gap-1 rounded-[4px] px-1.5 text-xs leading-[18px]"
          >
            <i className="ic-list-filter text-sm" aria-hidden="true" />
            {t("search.filters.label")}
            {isFilterMarked && <span aria-hidden="true" className="bg-action size-1.5 flex-none rounded-full" />}
          </button>
          {isFilterMarked && (
            <span id={`${filtersId}-set`} className="visually-hidden">
              {t("search.filters.isSet")}
            </span>
          )}
        </div>
        {isFiltersShown && (
          <div className="min-h-0 overflow-y-auto">
            <SearchFilters
              id={filtersId}
              text={text}
              onTextChange={(next) => {
                setText(next);
                searchSoon(next);
              }}
              folderPaths={folderPaths}
              canTellCreated={canTellCreated}
            />
          </div>
        )}
        {isEmpty && !isFiltersShown && <QueryExamples />}
        {hints.length > 0 && (
          <ul className="text-text-muted flex flex-col gap-0.5 px-0.5 text-xs leading-[18px]" aria-live="polite">
            {hints.map((hint) => (
              <li key={hint}>{hint}</li>
            ))}
          </ul>
        )}
        {summary !== null && (
          <div className="flex h-7 items-center justify-between gap-2 pl-0.5">
            <output className="text-text-muted min-w-0 truncate text-xs" aria-live="polite">
              {summary}
            </output>
            <div className="flex flex-none items-center">
              {results !== null && results.files.length > 0 && (
                <ViewButton label={t("search.showInExplorer")} onClick={() => onShowInExplorer(results.files)}>
                  <i className="ic-list-tree" aria-hidden="true" />
                </ViewButton>
              )}
              <SortButton sort={sort} onChange={onSortChange} canTellCreated={canTellCreated} />
            </div>
          </div>
        )}
      </search>

      <ResultList
        listRef={listRef}
        rows={rows}
        folders={folders}
        highlightedIndex={highlightedIndex}
        onKeyDown={handleListKeyDown}
        onRowClick={(row, index) => {
          highlight(index);
          openRow(row);
        }}
        onToggle={toggleCollapsed}
      />

      {footer.length > 0 && (
        <footer className="text-text-muted border-line flex flex-none flex-col gap-0.5 border-t px-2.5 py-1.5 text-xs leading-[18px]">
          {footer.map((line) => (
            <p key={line}>{line}</p>
          ))}
        </footer>
      )}
    </div>
  );
}

const EXAMPLE_KEYS = ["phrase", "exclude", "field", "folder", "modified"] as const;

/** What can be typed, shown while the field is empty, so the filters are found without the panel. */
function QueryExamples() {
  return (
    <div className="flex flex-col gap-2 px-0.5 pt-2 text-xs leading-[18px]">
      <p className="text-text-muted">{t("search.examples.intro")}</p>
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1">
        {EXAMPLE_KEYS.map((key) => (
          <div key={key} className="contents">
            <dt>
              <code className="text-text font-mono">{t(`search.examples.${key}.query`)}</code>
            </dt>
            <dd className="text-text-muted">{t(`search.examples.${key}.label`)}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** A file's id among the rows, which its folder and path make unique. */
const fileIdOf = (file: FileResult) => `${file.folderId}\u0000${file.path}`;

function buildRows(files: readonly FileResult[], collapsed: ReadonlySet<string>): Row[] {
  const rows: Row[] = [];
  for (const file of files) {
    const fileId = fileIdOf(file);
    const isCollapsed = collapsed.has(fileId);
    rows.push({ kind: "file", id: fileId, file, isCollapsed });
    if (!isCollapsed) {
      file.matches.forEach((match, index) =>
        rows.push({ kind: "match", id: `${fileId}#${index}`, file, match, fileId }),
      );
    }
  }
  return rows;
}

function describeProblem(problem: QueryProblem): string {
  switch (problem.kind) {
    case "unknown-key":
      return t("search.hints.unknownKey", { key: problem.key });
    case "shadowed-field":
      return t("search.hints.shadowedField", { key: problem.key });
    case "unreadable-value":
      if (problem.key === "modified" || problem.key === "created") {
        return t("search.hints.timeValue", { key: problem.key });
      }
      return problem.key === "size" ? t("search.hints.sizeValue") : t("search.hints.emptyValue", { key: problem.key });
  }
}

/** The hints below the field: the query's mistakes, then what limited the results. */
function describeHints(answer: SearchAnswer | null, isCreatedAsked: boolean): string[] {
  const hints: string[] = [];
  if (answer?.outcome.kind === "invalid-regex") {
    hints.push(t("findBar.invalidRegex"));
  }
  for (const problem of answer?.problems ?? []) {
    hints.push(describeProblem(problem));
  }
  if (isCreatedAsked) {
    hints.push(t("search.hints.createdUnavailable"));
  }
  if (answer?.isTimedOut) {
    hints.push(t("search.hints.timedOut"));
  }
  if (answer?.outcome.kind === "results" && answer.outcome.isTruncated) {
    hints.push(t("search.hints.truncated", { count: MAX_RESULT_MATCHES }));
  }
  // The same mistake written twice is said once.
  return [...new Set(hints)];
}

function describeSummary(results: { files: FileResult[]; matchCount: number } | null, isSearching: boolean): string {
  if (results === null || (isSearching && results.matchCount === 0)) {
    return isSearching ? t("search.searching") : "";
  }
  if (results.matchCount === 0) {
    return t("search.noResults");
  }
  return t("search.summary", {
    results: t("search.resultCount", { count: results.matchCount }),
    files: t("search.fileCount", { count: results.files.length }),
  });
}

/** The footer's lines: the index's progress or restart, then what it skipped and why. */
function describeFooter(
  { progress, counts, unreachableFolders: unlisted, isRestarting }: SearchViewProps["search"],
  closedFolders: number,
  maxOpenSizeMb: number,
  locale: string,
): string[] {
  const lines: string[] = [];
  if (isRestarting) {
    lines.push(t("search.restarting"));
  } else if (progress !== null) {
    lines.push(t("search.indexing", { done: progress.done, total: progress.total }));
  }
  const skipped = counts?.skipped;
  const parts: string[] = [];
  const unreachableFolders = unlisted + closedFolders;
  if (skipped && skipped["too-large"] > 0) {
    parts.push(t("search.skipped.tooLarge", { count: skipped["too-large"], limit: maxOpenSizeMb }));
  }
  const notText = (skipped?.binary ?? 0) + (skipped?.["no-reader"] ?? 0);
  if (notText > 0) {
    parts.push(t("search.skipped.notText", { count: notText }));
  }
  if (skipped && skipped.unreadable > 0) {
    parts.push(t("search.skipped.unreadable", { count: skipped.unreadable }));
  }
  if (skipped && skipped["over-memory"] > 0) {
    parts.push(t("search.skipped.overMemory", { count: skipped["over-memory"] }));
  }
  if (unreachableFolders > 0) {
    parts.push(t("search.skipped.unreachable", { count: unreachableFolders }));
  }
  if (parts.length > 0) {
    const count = (counts === null ? 0 : notSearchedFiles(counts)) + unreachableFolders;
    lines.push(
      t("search.notSearched", { count, list: new Intl.ListFormat(locale, { type: "conjunction" }).format(parts) }),
    );
  }
  return lines;
}

function notSearchedFiles({ skipped }: IndexCounts): number {
  return Object.values(skipped).reduce((total, count) => total + count, 0);
}

/** A field's label before a match in it; none for `content`, the usual place. */
function fieldLabel(field: string): string | null {
  switch (field) {
    case "content":
      return null;
    case "name":
      return t("search.fields.name");
    case "path":
      return t("search.fields.path");
    case "title":
      return t("search.fields.title");
    case "heading":
      return t("search.fields.heading");
    case "tag":
      return t("search.fields.tag");
    case "header":
      return t("search.fields.header");
    default:
      // A front-matter key, shown as the file writes it.
      return field;
  }
}

interface ResultListProps {
  listRef: RefObject<HTMLDivElement | null>;
  rows: readonly Row[];
  folders: readonly SearchFolder[];
  highlightedIndex: number;
  onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => void;
  onRowClick: (row: Row, index: number) => void;
  onToggle: (fileId: string) => void;
}

/** The results, of which only the rows on screen are drawn, since a search can list 10,000 matches. */
function ResultList({ listRef, rows, folders, highlightedIndex, onKeyDown, onRowClick, onToggle }: ResultListProps) {
  const [scrollTop, setScrollTop] = useState(0);
  const [height, setHeight] = useState(0);
  const idPrefix = useId();

  useEffect(() => {
    const list = listRef.current;
    if (!list || typeof ResizeObserver === "undefined") {
      return undefined;
    }
    const observer = new ResizeObserver(() => setHeight(list.clientHeight));
    observer.observe(list);
    setHeight(list.clientHeight);
    return () => observer.disconnect();
  }, [listRef]);

  const first = Math.max(0, Math.floor(scrollTop / ROW_PX) - OVERSCAN_ROWS);
  const visibleCount = height > 0 ? Math.ceil(height / ROW_PX) + 2 * OVERSCAN_ROWS : UNMEASURED_ROWS;
  const shown = rows.slice(first, first + visibleCount);
  const folderNames = new Map(folders.map((folder) => [folder.id, folder.name]));

  return (
    <div
      ref={listRef}
      role="tree"
      aria-label={t("search.results")}
      tabIndex={rows.length > 0 ? 0 : -1}
      aria-activedescendant={highlightedIndex >= 0 ? `${idPrefix}-${highlightedIndex}` : undefined}
      onKeyDown={onKeyDown}
      onScroll={(event: UIEvent<HTMLDivElement>) => setScrollTop(event.currentTarget.scrollTop)}
      className="relative min-h-0 flex-1 overflow-y-auto px-1 pb-2 focus-visible:outline-none"
    >
      <div style={{ height: rows.length * ROW_PX }} className="relative">
        {shown.map((row, offset) => {
          const index = first + offset;
          const isHighlighted = index === highlightedIndex;
          return (
            // A row takes no focus, so a click leaves it on the tree, which takes the keys and points at its
            // row with aria-activedescendant; a focused row would lose focus once scrolled out and unmounted.
            // oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/interactive-supports-focus -- as above
            <div
              key={row.id}
              id={`${idPrefix}-${index}`}
              role="treeitem"
              aria-level={row.kind === "file" ? 1 : 2}
              aria-expanded={row.kind === "file" ? !row.isCollapsed : undefined}
              aria-selected={isHighlighted}
              onClick={() => onRowClick(row, index)}
              style={{ top: index * ROW_PX, height: ROW_PX }}
              className={`absolute inset-x-0 flex cursor-pointer items-center gap-1.5 rounded-md pr-2 text-[13px] leading-5 ${
                isHighlighted ? "bg-selected text-text-strong" : "text-text hover:bg-hover"
              }`}
            >
              {row.kind === "file" ? (
                <FileRow row={row} folderName={folderNames.get(row.file.folderId) ?? ""} onToggle={onToggle} />
              ) : (
                <MatchRow match={row.match} />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function FileRow({
  row,
  folderName,
  onToggle,
}: {
  row: Extract<Row, { kind: "file" }>;
  folderName: string;
  onToggle: (fileId: string) => void;
}) {
  const { file } = row;
  const slash = file.path.lastIndexOf("/");
  const name = file.path.slice(slash + 1);
  const dot = name.lastIndexOf(".");
  const extension = dot > 0 ? name.slice(dot + 1).toLowerCase() : "";
  const location = [folderName, ...(slash > 0 ? file.path.slice(0, slash).split("/") : [])].filter(Boolean).join(" / ");
  return (
    <>
      <button
        type="button"
        tabIndex={-1}
        aria-hidden="true"
        // Focus stays on the tree, which points at its rows, rather than on a button screen readers don't see.
        onMouseDown={(event) => event.preventDefault()}
        onClick={(event) => {
          event.stopPropagation();
          onToggle(row.id);
        }}
        className="text-text-faint flex size-5 flex-none items-center justify-center"
      >
        <span className={`flex transition-transform duration-100 ${row.isCollapsed ? "" : "rotate-90"}`}>
          <i className="ic-chevron-right text-sm" aria-hidden="true" />
        </span>
      </button>
      <FileIcon extension={extension} className="text-text-faint flex-none text-sm" />
      {/* The folders give way before the name, from their start, since the nearest folder tells files apart;
          the name shrinks only past the row's width. */}
      <span className="flex min-w-0 items-baseline overflow-hidden whitespace-nowrap">
        {/* The name and folders in the width Read-only leaves, so the name's own limit is that width. */}
        <span className="flex min-w-0 items-baseline overflow-hidden">
          <span className="max-w-full flex-none truncate">{name}</span>
          {location !== "" && (
            // Right to left only so the cut and its ellipsis fall at the start; the text inside stays left to right.
            <span className="text-text-faint ml-1.5 min-w-0 shrink-[100] overflow-hidden text-xs text-ellipsis [direction:rtl]">
              <span dir="ltr">{location}</span>
            </span>
          )}
        </span>
        {file.isReadOnly && <span className="text-text-faint ml-1.5 flex-none text-xs">{t("search.readOnly")}</span>}
      </span>
      <span className="text-text-muted ml-auto flex-none pl-1 text-xs tabular-nums">
        <span aria-hidden="true">{file.matches.length.toLocaleString()}</span>
        <span className="visually-hidden">{t("search.matchCount", { count: file.matches.length })}</span>
      </span>
    </>
  );
}

function MatchRow({ match }: { match: FieldMatch }) {
  const { text, from, to, isTrimmed } = match.preview;
  const label = fieldLabel(match.field);
  const before = `${isTrimmed ? "…" : ""}${text.slice(0, from)}`;
  const lead = before.trimEnd();
  // When the line doesn't fit, the text after the match gives way first, then the text before it, cut
  // from its start, so the match stays in view: the preview keeps more before it than a narrow column fits.
  // The match itself shrinks only past the row's width, since a fraction of a pixel less shows its ellipsis.
  // The parts are hidden from assistive technology, which reads the line once, whole: a name built from
  // the parts drops the space kept in a part of its own.
  return (
    <>
      <span aria-hidden="true" className="flex min-w-0 items-baseline overflow-hidden pl-[26px] whitespace-pre">
        {label !== null && <span className="text-text-faint mr-1.5 flex-none text-xs">{label}</span>}
        {/* The line in the width the label leaves, so the match's own limit is that width and not the row's. */}
        <span className="flex min-w-0 items-baseline overflow-hidden">
          {lead !== "" && (
            // Right to left only so the cut and its ellipsis fall at the start; the text inside stays left to right.
            <span className="min-w-0 shrink-[100] overflow-hidden text-ellipsis [direction:rtl]">
              <span dir="ltr">{lead}</span>
            </span>
          )}
          {/* Outside the right-to-left part, whose line-end spaces the bidi rules would move to its far side. */}
          {before.length > lead.length && <span className="flex-none">{before.slice(lead.length)}</span>}
          <mark className="bg-highlight-soft text-text-strong max-w-full flex-none overflow-hidden rounded-[2px] text-ellipsis">
            {text.slice(from, to)}
          </mark>
          <span className="min-w-0 shrink-[10000] overflow-hidden text-ellipsis">{text.slice(to)}</span>
        </span>
      </span>
      <span className="visually-hidden">{`${label === null ? "" : `${label} `}${before}${text.slice(from)}`}</span>
    </>
  );
}

const SORT_KEYS: readonly SearchSortKey[] = ["relevance", "name", "modified", "size", "matches", "created"];

function SortButton({
  sort,
  onChange,
  canTellCreated,
}: {
  sort: SearchSort;
  onChange: (sort: SearchSort) => void;
  canTellCreated: boolean;
}) {
  const [button, setButton] = useState<HTMLButtonElement | null>(null);
  const [anchor, setAnchor] = useState<{ x: number; y: number } | null>(null);
  const labels: Record<SearchSortKey, string> = {
    relevance: t("search.sortBy.relevance"),
    name: t("search.sortBy.name"),
    modified: t("search.sortBy.modified"),
    size: t("search.sortBy.size"),
    matches: t("search.sortBy.matches"),
    created: t("search.sortBy.created"),
  };
  const items: MenuEntry[] = [
    ...SORT_KEYS.filter((key) => key !== "created" || canTellCreated).map((key) => ({
      label: labels[key],
      selected: sort.key === key,
      onSelect: () => onChange({ ...sort, key }),
    })),
    MENU_SEPARATOR,
    {
      label: t("search.reverse"),
      checked: sort.isReversed,
      onSelect: () => onChange({ ...sort, isReversed: !sort.isReversed }),
    },
  ];
  const label = `${t("search.sort")}: ${labels[sort.key]}`;
  return (
    <>
      <Tooltip text={label} position="bottom" className="flex flex-none">
        {(bubbleId) => (
          <button
            ref={setButton}
            type="button"
            aria-label={label}
            aria-haspopup="menu"
            aria-expanded={anchor !== null}
            aria-describedby={bubbleId}
            onClick={() => {
              if (anchor || !button) {
                setAnchor(null);
                return;
              }
              const rect = button.getBoundingClientRect();
              setAnchor({ x: rect.left, y: rect.bottom + MENU_GAP_PX });
            }}
            className="icon-button size-6 text-[15px]"
          >
            <i className="ic-arrow-down-wide-narrow" aria-hidden="true" />
          </button>
        )}
      </Tooltip>
      {anchor && (
        <Menu
          label={t("search.sort")}
          items={items}
          x={anchor.x}
          y={anchor.y}
          onClose={() => setAnchor(null)}
          returnFocusTo={button}
          ignorePointerDownIn={button}
        />
      )}
    </>
  );
}

/** A sunk field with no border, its toggles inside its end, as the find bar's. */
const FIELD_CLASS =
  "input-group soft edgeless w-full min-w-0 [--control-height:2rem] [--input-group-gap:2px] [--input-group-pad:0.375rem] [--ui-radius:4px]";

function ToggleButton({
  label,
  icon,
  pressed,
  onClick,
}: {
  label: string;
  icon: ReactNode;
  pressed: boolean;
  onClick: () => void;
}) {
  return (
    <Tooltip text={label} position="bottom" className="flex flex-none">
      {(bubbleId) => (
        <button
          type="button"
          onClick={onClick}
          aria-label={label}
          aria-pressed={pressed}
          aria-describedby={bubbleId}
          className="icon-button size-6 rounded-[4px] text-[15px]"
        >
          {icon}
        </button>
      )}
    </Tooltip>
  );
}

function ViewButton({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <Tooltip text={label} position="bottom" className="flex flex-none">
      {(bubbleId) => (
        <button
          type="button"
          aria-label={label}
          aria-describedby={bubbleId}
          onClick={onClick}
          className="icon-button size-7 text-base"
        >
          {children}
        </button>
      )}
    </Tooltip>
  );
}
