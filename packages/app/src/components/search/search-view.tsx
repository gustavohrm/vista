import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
  type RefObject,
  type UIEvent,
} from "react";

import { joinFilterValues, setFilterText } from "../../domain/search/filter-text";
import { MAX_RESULT_MATCHES, type FieldMatch, type FileResult, type SearchFolder } from "../../domain/search/match";
import { parseQuery, type QueryProblem } from "../../domain/search/query";
import { createReplacer, isReplaceableMatch, type Replacer, type ReplaceSpec } from "../../domain/search/replace";
import type { IndexCounts } from "../../domain/search/search-index";
import { sortResults, type SearchSort, type SearchSortKey } from "../../domain/search/sort-results";
import { t, useLocale } from "../../i18n";
import type { SearchAnswer } from "../../state/index-worker-port";
import type { WorkspaceSearch } from "../../state/use-workspace-search";
import { Tooltip } from "../feedback/tooltip";
import { FileIcon } from "../layout/file-icon";
import { Menu, type MenuEntry } from "../menu/menu";
import { countPanelFilters, SearchFilters } from "./search-filters";

/** How long typing pauses before the query runs; Enter runs it at once. */
export const SEARCH_DELAY_MS = 250;
/** Each row's height; the list draws only the rows on screen, so it places each from these heights. */
const ROW_PX = 22;
/** The space above each file after the first in the list, which sets the files apart. */
const FILE_GAP_PX = 12;
/** How far each level of the tree is indented. */
const INDENT_PX = 12;
/** Rows drawn above and below the visible ones, so a fast scroll doesn't show a gap. */
const OVERSCAN_ROWS = 10;
/** Rows drawn before the list has been measured, as in a test environment that has no layout. */
const UNMEASURED_ROWS = 50;
const MENU_GAP_PX = 4;
const NO_FIELD_NAMES: ReadonlySet<string> = new Set();
/** The keys that move through the results, which leave a selection made with the pointer. */
const NAVIGATION_KEYS: ReadonlySet<string> = new Set([
  "ArrowDown",
  "ArrowUp",
  "Home",
  "End",
  "ArrowLeft",
  "ArrowRight",
]);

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
  /** Whether the replace row opens, as Replace in Files asks. */
  isReplace?: boolean;
}

/** A file Replace All left in the results, with why, in the interface language. */
export interface ReplaceSkip {
  file: FileResult;
  reason: string;
}

/** How the results are laid out: files one after another, or in their folders. */
type ResultLayout = "list" | "tree";

type Row =
  | { kind: "folder"; id: string; depth: number; parentId: string | null; name: string; isCollapsed: boolean }
  | { kind: "file"; id: string; depth: number; parentId: string | null; file: FileResult; isCollapsed: boolean }
  | { kind: "match"; id: string; depth: number; parentId: string; file: FileResult; match: FieldMatch };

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
  /** Opens each of several files in a tab, in its default view, as Enter does on several selected rows. */
  onOpenFiles: (files: FileResult[]) => void;
  /** Whether files can be written in place; not for a folder opened in the web's fallback mode. */
  canReplace: boolean;
  /**
   * Replaces the matches in the files after asking, as Replace All does.
   *
   * @returns The files left as they were, with why, or null when the user said no.
   */
  onReplace: (files: FileResult[], spec: ReplaceSpec) => Promise<readonly ReplaceSkip[] | null>;
}

/**
 * The Search view, as `docs/specs/search.md`, "The Search view", describes: the title with the
 * syntax help, the buttons that lay out the results, show the Filters panel, and refresh; the field
 * and its toggles, the hints that say a query's mistakes, a summary with the Sort control, the
 * results as a list of files or in their folders, and a footer that counts what the index skipped.
 * The query runs as typing pauses, and again in place each time the index changes, so the results
 * follow a save.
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
  onOpenFiles,
  canReplace,
  onReplace,
}: SearchViewProps) {
  const locale = useLocale();
  const [text, setText] = useState("");
  const [answer, setAnswer] = useState<SearchAnswer | null>(null);
  const [isSearching, setIsSearching] = useState(false);
  /** The query and toggles the answer is for, so Replace All waits until results for what is set now arrive. */
  const [answeredFor, setAnsweredFor] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(() => new Set());
  const [dismissed, setDismissed] = useState<ReadonlySet<string>>(() => new Set());
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  /** The rows Ctrl+click and Shift+click selected, by id; empty while only the highlighted row counts. */
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set());
  /** The row Shift+click selects from: the last row clicked without Shift. */
  const anchorIdRef = useRef<string | null>(null);
  const [isFiltersShown, setIsFiltersShown] = useState(false);
  const [isReplaceShown, setIsReplaceShown] = useState(false);
  const [replacement, setReplacement] = useState("");
  const [isReplacing, setIsReplacing] = useState(false);
  /** Why Replace All left each file as it was, by file id, until the query changes. */
  const [skipReasons, setSkipReasons] = useState<ReadonlyMap<string, string>>(() => new Map());
  const [layout, setLayout] = useState<ResultLayout>("list");
  const filtersId = useId();
  const fieldRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const filtersButtonRef = useRef<HTMLButtonElement>(null);

  const searchRef = useRef(search.search);
  searchRef.current = search.search;
  const stopRef = useRef(search.stopSearch);
  stopRef.current = search.stopSearch;
  const runIdRef = useRef(0);
  /** The query last run, so a new query, however it runs, starts with every row open and nothing dismissed. */
  const ranTextRef = useRef("");
  const run = useCallback(async (query: string, options: SearchToggles) => {
    runIdRef.current += 1;
    if (query !== ranTextRef.current) {
      ranTextRef.current = query;
      setCollapsed(new Set());
      setDismissed(new Set());
      setSelected(new Set());
      setSkipReasons(new Map());
    }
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
      setAnsweredFor(searchKeyOf(query, options));
    }
  }, []);

  const textRef = useRef(text);
  textRef.current = text;
  const togglesRef = useRef(toggles);
  togglesRef.current = toggles;

  // Typing searches once it pauses.
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const searchSoon = (query: string) => {
    clearTimeout(typingTimerRef.current);
    typingTimerRef.current = setTimeout(() => void run(query, togglesRef.current), SEARCH_DELAY_MS);
  };
  const searchNow = () => {
    clearTimeout(typingTimerRef.current);
    void run(textRef.current, togglesRef.current);
  };
  useEffect(() => () => clearTimeout(typingTimerRef.current), []);

  // A toggle, or a change to the index, searches again at once, keeping the rows the user collapsed and
  // dismissed while the query is the same.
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
  const isReplaceRequested = focusRequest?.isReplace ?? false;
  useEffect(() => {
    if (serial === undefined) {
      return;
    }
    if (isReplaceRequested) {
      setIsReplaceShown(true);
    }
    const next =
      requestedFolder === undefined
        ? requestedText
        : setFilterText(textRef.current, "in", joinFilterValues([requestedFolder]));
    if (next !== null && next !== textRef.current) {
      setText(next);
      clearTimeout(typingTimerRef.current);
      void run(next, togglesRef.current);
    }
    fieldRef.current?.focus();
    fieldRef.current?.select();
    onFocusHandledRef.current();
  }, [serial, requestedText, requestedFolder, isReplaceRequested, run]);

  const results = answer?.outcome.kind === "results" ? answer.outcome : null;
  const matchKeys = useMemo(() => keyMatches(results?.files ?? []), [results]);
  const files = useMemo(
    () => sortResults(withoutDismissed(results?.files ?? [], dismissed, matchKeys), sort),
    [results, dismissed, matchKeys, sort],
  );
  const shown = useMemo(
    () =>
      results === null ? null : { files, matchCount: files.reduce((total, file) => total + file.matches.length, 0) },
    [results, files],
  );
  const rows = useMemo(
    () => buildRows(files, folders, collapsed, layout, matchKeys),
    [files, folders, collapsed, layout, matchKeys],
  );
  // Every row with nothing collapsed, for the order the layout shows files in and the ids still in the results.
  const expandedRows = useMemo(
    () => buildRows(files, folders, new Set(), layout, matchKeys),
    [files, folders, layout, matchKeys],
  );
  // The selection without rows that left the results, as a dismissed row or a match an edit removed.
  const liveSelected = useMemo(() => {
    if (selected.size === 0) {
      return selected;
    }
    const ids = new Set(expandedRows.map((row) => row.id));
    return new Set([...selected].filter((id) => ids.has(id)));
  }, [expandedRows, selected]);
  const tops = useMemo(() => rowTops(rows, layout), [rows, layout]);
  const highlightedIndex = rows.findIndex((row) => row.id === highlightedId);

  const isCreatedAsked = useMemo(() => {
    if (canTellCreated || !/created:/i.test(text)) {
      return false;
    }
    // Whether the query has a `created:` filter doesn't depend on the time, so any time does.
    const query = parseQuery(text, { isRegex, fieldNames: NO_FIELD_NAMES, now: new Date(0) });
    return query.filters.some((filter) => filter.key === "created");
  }, [canTellCreated, isRegex, text]);

  // What each match becomes while the replace row shows, with the pattern the search ran.
  const pattern = answer?.pattern ?? null;
  const replaceSpec = useMemo<ReplaceSpec>(
    () => ({ replacement, pattern, isMatchCase, isWholeWord }),
    [replacement, pattern, isMatchCase, isWholeWord],
  );
  const replacer = useMemo(
    () => (isReplaceShown && canReplace ? createReplacer(replaceSpec) : null),
    [canReplace, isReplaceShown, replaceSpec],
  );
  const canReplaceAll =
    canReplace &&
    !isReplacing &&
    !isSearching &&
    answeredFor === searchKeyOf(text, toggles) &&
    files.some((file) => file.matches.some(isReplaceableMatch));

  const replaceAll = async () => {
    if (!canReplaceAll) {
      return;
    }
    setIsReplacing(true);
    // The field stays editable meanwhile; a new query's results don't take this one's reasons.
    const query = ranTextRef.current;
    try {
      const skipped = await onReplace(files, replaceSpec);
      if (skipped !== null && ranTextRef.current === query) {
        setSkipReasons(new Map(skipped.map(({ file, reason }) => [fileIdOf(file), reason])));
      }
    } finally {
      setIsReplacing(false);
    }
  };

  const isEmpty = text.trim() === "";
  const hints = isEmpty ? [] : describeHints(answer, isCreatedAsked);
  const summary = isEmpty ? null : describeSummary(shown, isSearching);
  const footer = describeFooter(search, closedFolders, maxOpenSizeMb, locale);
  const hasResults = !isEmpty && files.length > 0;
  const filterCount = countPanelFilters(text);

  const toggle = (name: keyof SearchToggles) => onTogglesChange({ ...toggles, [name]: !toggles[name] });

  const toggleCollapsed = (id: string) =>
    setCollapsed((previous) => {
      const next = new Set(previous);
      if (!next.delete(id)) {
        next.add(id);
      }
      return next;
    });

  const collapseAll = () =>
    setCollapsed(new Set(expandedRows.filter((row) => row.kind !== "match").map((row) => row.id)));

  // The highlight goes to the first row after the dismissed one that is still shown, or to the last row,
  // so Delete can go on. A file's and a match's row ids are the keys `withoutDismissed` reads.
  const dismiss = (row: Row, index: number) => {
    if (row.kind === "folder") {
      return;
    }
    const nextDismissed = new Set(dismissed).add(row.id);
    const nextFiles = sortResults(withoutDismissed(results?.files ?? [], nextDismissed, matchKeys), sort);
    const nextIds = new Set(buildRows(nextFiles, folders, collapsed, layout, matchKeys).map((next) => next.id));
    const successor = rows.slice(index + 1).find((next) => nextIds.has(next.id));
    setDismissed(nextDismissed);
    setHighlightedId(successor?.id ?? [...nextIds].at(-1) ?? null);
  };

  const chooseRow = (row: Row) => {
    if (row.kind === "folder") {
      toggleCollapsed(row.id);
    } else {
      onOpen(row.file, row.kind === "match" ? row.match : null);
    }
  };

  // Each file opens once, in the order the layout shows it, whether its row or a match in it was selected, and
  // even when its matches or folder are collapsed.
  const openSelected = () => {
    const chosen = new Map<FileResult, FieldMatch | null>();
    for (const row of expandedRows) {
      if (row.kind === "file" && liveSelected.has(row.id)) {
        chosen.set(row.file, null);
      } else if (row.kind === "match" && liveSelected.has(row.id) && !chosen.has(row.file)) {
        chosen.set(row.file, row.match);
      }
    }
    const [only] = chosen;
    // One selected row opens as choosing it does, at its match.
    if (only !== undefined && chosen.size === 1 && liveSelected.size === 1) {
      onOpen(only[0], only[1]);
    } else if (chosen.size > 0) {
      onOpenFiles([...chosen.keys()]);
    }
  };

  // Ctrl+click adds or removes a row, starting from the highlighted one; Shift+click selects the rows from
  // the anchor to it. Neither opens a file. A folder isn't selected, since it is no file to open.
  const clickRow = (row: Row, index: number, event: MouseEvent) => {
    const isAdding = event.ctrlKey || event.metaKey;
    if (row.kind === "folder" || (!isAdding && !event.shiftKey)) {
      anchorIdRef.current = row.id;
      setSelected(new Set());
      highlight(index);
      chooseRow(row);
      return;
    }
    if (event.shiftKey) {
      const anchorIndex = rows.findIndex((candidate) => candidate.id === (anchorIdRef.current ?? highlightedId));
      const start = anchorIndex < 0 ? index : anchorIndex;
      setSelected(
        new Set(
          rows
            .slice(Math.min(start, index), Math.max(start, index) + 1)
            .filter((candidate) => candidate.kind !== "folder")
            .map((candidate) => candidate.id),
        ),
      );
    } else {
      const highlighted = rows[highlightedIndex];
      const next = new Set(
        liveSelected.size > 0 || highlighted === undefined || highlighted.kind === "folder"
          ? liveSelected
          : [highlighted.id],
      );
      if (!next.delete(row.id)) {
        next.add(row.id);
      }
      setSelected(next);
      anchorIdRef.current = row.id;
    }
    highlight(index);
  };

  const highlight = (index: number) => {
    const row = rows[index];
    if (!row) {
      return;
    }
    setHighlightedId(row.id);
    const list = listRef.current;
    const top = tops[index];
    if (list && top !== undefined) {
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
    } else if (event.key === "Escape" && isFiltersShown) {
      // The field sits outside the panel, so its Escape never reaches the panel's own. Focus stays
      // in the field, where the user is typing.
      event.stopPropagation();
      setIsFiltersShown(false);
    }
  };

  const handleListKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const row = rows[highlightedIndex];
    const isOpenParent = row !== undefined && row.kind !== "match" && !row.isCollapsed;
    // Moving with the keys leaves the selection, as in a list of files, so Enter opens the row reached.
    if (NAVIGATION_KEYS.has(event.key)) {
      setSelected(new Set());
      anchorIdRef.current = null;
    }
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
        if (isOpenParent) {
          toggleCollapsed(row.id);
        } else if (row && row.parentId !== null) {
          highlight(rows.findIndex((candidate) => candidate.id === row.parentId));
        }
        break;
      case "ArrowRight":
        if (row !== undefined && row.kind !== "match") {
          if (row.isCollapsed) {
            toggleCollapsed(row.id);
          } else {
            highlight(highlightedIndex + 1);
          }
        }
        break;
      case "Enter":
        if (liveSelected.size > 0) {
          openSelected();
        } else if (row) {
          chooseRow(row);
        }
        break;
      case "Delete":
        if (row) {
          dismiss(row, highlightedIndex);
        }
        break;
      default:
        return;
    }
    event.preventDefault();
  };

  const closeFilters = useCallback((isFocusReturned: boolean) => {
    setIsFiltersShown(false);
    if (isFocusReturned) {
      filtersButtonRef.current?.focus();
    }
  }, []);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* The title sits as far from the rail's glyphs as the last button's glyph sits from the frame,
          and the field, summary, and results line up under it. */}
      <div className="flex h-9 flex-none items-center justify-between gap-2 pr-3.5 pl-[7px]">
        <div className="flex min-w-0 items-center gap-0.5">
          <span className="text-text-muted min-w-0 truncate text-xs font-semibold">{t("search.label")}</span>
          <SyntaxHelp />
        </div>
        <div className="flex flex-none items-center">
          {hasResults &&
            (layout === "list" ? (
              <ViewButton label={t("search.viewAsTree")} onClick={() => setLayout("tree")}>
                <i className="ic-list-tree" aria-hidden="true" />
              </ViewButton>
            ) : (
              <ViewButton label={t("search.viewAsList")} onClick={() => setLayout("list")}>
                <i className="ic-list" aria-hidden="true" />
              </ViewButton>
            ))}
          {hasResults && (
            <ViewButton label={t("sidebar.collapseAll")} onClick={collapseAll}>
              <i className="ic-chevrons-down-up" aria-hidden="true" />
            </ViewButton>
          )}
          <FiltersButton
            buttonRef={filtersButtonRef}
            panelId={filtersId}
            isShown={isFiltersShown}
            count={filterCount}
            onClick={() => setIsFiltersShown((shown) => !shown)}
          />
          <ViewButton label={t("search.refresh")} onClick={search.refresh}>
            <i className="ic-refresh-cw" aria-hidden="true" />
          </ViewButton>
        </div>
      </div>

      <search className="flex flex-none flex-col gap-1 pr-3.5 pb-1 pl-[7px]" aria-label={t("search.label")}>
        {/* The Filters panel floats below the field, over the results, so showing it moves nothing. */}
        <div className="relative">
          <div className={FIELD_CLASS}>
            <ReplaceChevron isShown={isReplaceShown} onClick={() => setIsReplaceShown((shown) => !shown)} />
            <input
              ref={fieldRef}
              type="text"
              aria-label={t("search.field")}
              aria-invalid={answer?.outcome.kind === "invalid-regex" || undefined}
              placeholder={t("search.placeholder")}
              value={text}
              onChange={(event) => {
                setText(event.target.value);
                searchSoon(event.target.value);
              }}
              onKeyDown={handleFieldKeyDown}
              className="ipt min-w-0 flex-1 text-[13px]"
            />
            <ToggleButton
              isInField
              label={t("findBar.matchCase")}
              pressed={isMatchCase}
              onClick={() => toggle("isMatchCase")}
              icon={<i className="ic-case-sensitive" aria-hidden="true" />}
            />
            <ToggleButton
              isInField
              label={t("findBar.matchWholeWord")}
              pressed={isWholeWord}
              onClick={() => toggle("isWholeWord")}
              icon={<i className="ic-whole-word" aria-hidden="true" />}
            />
            <ToggleButton
              isInField
              label={t("findBar.useRegex")}
              pressed={isRegex}
              onClick={() => toggle("isRegex")}
              icon={<i className="ic-regex" aria-hidden="true" />}
            />
          </div>
          {isFiltersShown && (
            <FiltersPanel buttonRef={filtersButtonRef} onClose={closeFilters}>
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
            </FiltersPanel>
          )}
        </div>
        {isReplaceShown &&
          (canReplace ? (
            <div className={FIELD_CLASS}>
              <input
                type="text"
                aria-label={t("search.replace.field")}
                placeholder={t("findBar.replace")}
                value={replacement}
                onChange={(event) => setReplacement(event.target.value)}
                className="ipt min-w-0 flex-1 text-[13px]"
              />
              <ToggleButton
                isInField
                label={t("search.replace.all")}
                disabled={!canReplaceAll}
                onClick={() => void replaceAll()}
                icon={<i className="ic-replace-all" aria-hidden="true" />}
              />
            </div>
          ) : (
            <p className="text-text-muted text-xs leading-[18px]">{t("search.replace.unavailable")}</p>
          ))}
        {isEmpty && <p className="text-text-muted pt-2 text-xs leading-[18px]">{t("search.intro")}</p>}
        {hints.length > 0 && (
          <ul className="text-text-muted flex flex-col gap-0.5 text-xs leading-[18px]" aria-live="polite">
            {hints.map((hint) => (
              <li key={hint}>{hint}</li>
            ))}
          </ul>
        )}
        {summary !== null && (
          <div className="flex h-7 items-center justify-between gap-2">
            <output className="text-text min-w-0 truncate text-xs font-semibold" aria-live="polite">
              {summary}
            </output>
            {hasResults && <SortButton sort={sort} onChange={onSortChange} canTellCreated={canTellCreated} />}
          </div>
        )}
      </search>

      <ResultList
        listRef={listRef}
        rows={rows}
        tops={tops}
        layout={layout}
        folders={folders}
        highlightedIndex={highlightedIndex}
        selected={liveSelected}
        replacer={replacer}
        skipReasons={skipReasons}
        onKeyDown={handleListKeyDown}
        onRowClick={clickRow}
        onToggle={toggleCollapsed}
        onDismiss={dismiss}
      />

      {footer.length > 0 && (
        <footer className="text-text-muted border-line flex flex-none flex-col gap-0.5 border-t py-1.5 pr-3.5 pl-[7px] text-xs leading-[18px]">
          {footer.map((line) => (
            <p key={line}>{line}</p>
          ))}
        </footer>
      )}
    </div>
  );
}

const EXAMPLE_KEYS = ["phrase", "exclude", "field", "folder", "modified"] as const;

/** The `?` beside the title, whose tooltip shows what can be typed, so the filters are found without the panel. */
function SyntaxHelp() {
  const content = (
    <>
      <span className="text-text-strong mb-1.5 font-semibold">{t("search.syntax")}</span>
      <span className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1">
        {EXAMPLE_KEYS.map((key) => (
          <span key={key} className="contents">
            <code className="text-text-strong font-mono">{t(`search.examples.${key}.query`)}</code>
            <span className="text-text-muted">{t(`search.examples.${key}.label`)}</span>
          </span>
        ))}
      </span>
    </>
  );
  return (
    <Tooltip text={t("search.syntax")} content={content} position="bottom" className="flex flex-none">
      {(bubbleId) => (
        <button
          type="button"
          aria-label={t("search.syntax")}
          aria-describedby={bubbleId}
          className="icon-button size-6 text-[15px]"
        >
          <i className="ic-circle-help" aria-hidden="true" />
        </button>
      )}
    </Tooltip>
  );
}

function FiltersButton({
  buttonRef,
  panelId,
  isShown,
  count,
  onClick,
}: {
  buttonRef: RefObject<HTMLButtonElement | null>;
  panelId: string;
  isShown: boolean;
  count: number;
  onClick: () => void;
}) {
  const label = t("search.filters.label");
  const countId = `${panelId}-count`;
  return (
    <Tooltip text={label} position="bottom" className="flex flex-none">
      {(bubbleId) => (
        <button
          ref={buttonRef}
          type="button"
          aria-label={label}
          aria-expanded={isShown}
          aria-controls={isShown ? panelId : undefined}
          aria-describedby={count > 0 ? `${bubbleId} ${countId}` : bubbleId}
          onClick={onClick}
          className={`icon-button relative size-7 text-base ${isShown ? "bg-selected text-text" : ""}`}
        >
          <i className="ic-list-filter" aria-hidden="true" />
          {count > 0 && (
            <span
              aria-hidden="true"
              className="bg-action text-action-text absolute top-0 right-0 flex h-3.5 min-w-3.5 items-center justify-center rounded-full px-0.5 text-[10px] leading-none font-semibold tabular-nums"
            >
              {count}
            </span>
          )}
          {count > 0 && (
            <span id={countId} className="visually-hidden">
              {t("search.filters.setCount", { count })}
            </span>
          )}
        </button>
      )}
    </Tooltip>
  );
}

/**
 * The floating surface the Filters panel shows in, below the field. It takes focus as it opens, and
 * Escape or a press outside it, its button, and the field closes it. The field stays out of that,
 * so a filter typed there checks its box while the panel shows.
 */
function FiltersPanel({
  buttonRef,
  onClose,
  children,
}: {
  buttonRef: RefObject<HTMLButtonElement | null>;
  onClose: (isFocusReturned: boolean) => void;
  children: ReactNode;
}) {
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    panelRef.current?.querySelector<HTMLElement>("input, select, button")?.focus();
  }, []);

  useEffect(() => {
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      // The panel's parent holds the field too.
      if (target && (panelRef.current?.parentElement?.contains(target) || buttonRef.current?.contains(target))) {
        return;
      }
      onClose(false);
    };
    document.addEventListener("pointerdown", handlePointerDown);
    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, [buttonRef, onClose]);

  return (
    // oxlint-disable-next-line jsx-a11y/no-static-element-interactions -- Escape closes the panel from any control in it
    <div
      ref={panelRef}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.stopPropagation();
          onClose(true);
        }
      }}
      className="vista-pop card soft floating absolute inset-x-0 top-full z-30 mt-1 max-h-[min(28rem,60vh)] overflow-y-auto p-3 [--ui-radius-surface:8px]"
    >
      {children}
    </div>
  );
}

/** A file's id among the rows, which its folder and path make unique. */
const fileIdOf = (file: FileResult) => `${file.folderId}\u0000${file.path}`;

/** A query with its toggles, compared to tell whether an answer is for what is set now. */
const searchKeyOf = (query: string, { isRegex, isMatchCase, isWholeWord }: SearchToggles) =>
  JSON.stringify([query, isRegex, isMatchCase, isWholeWord]);

function pushFile(
  rows: Row[],
  file: FileResult,
  depth: number,
  parentId: string | null,
  collapsed: ReadonlySet<string>,
  matchKeys: ReadonlyMap<FieldMatch, string>,
) {
  const fileId = fileIdOf(file);
  const isCollapsed = collapsed.has(fileId);
  rows.push({ kind: "file", id: fileId, depth, parentId, file, isCollapsed });
  if (!isCollapsed) {
    for (const match of file.matches) {
      const id = matchKeys.get(match) ?? "";
      rows.push({ kind: "match", id, depth: depth + 1, parentId: fileId, file, match });
    }
  }
}

/**
 * Each match's key for dismissing it: its file, field, and line's text with where it lies on it, and how many
 * matches before it in the file share those. Its offset is left out, since an edit above the match, saved or
 * not, moves it while the user still sees the same match, so a dismissed match stays dismissed as the
 * results are searched again in place. It is the match's row id too, so a highlighted match keeps its
 * row as others are dismissed.
 */
function keyMatches(files: readonly FileResult[]): ReadonlyMap<FieldMatch, string> {
  const keys = new Map<FieldMatch, string>();
  for (const file of files) {
    const seen = new Map<string, number>();
    for (const match of file.matches) {
      const { text, from, to } = match.preview;
      const base = `${fileIdOf(file)}\u0000${match.field}\u0000${from}\u0000${to}\u0000${text}`;
      const count = seen.get(base) ?? 0;
      seen.set(base, count + 1);
      keys.set(match, `${base}\u0000${count}`);
    }
  }
  return keys;
}

/** The results without the files and matches dismissed, and without a file whose every match was. */
function withoutDismissed(
  files: readonly FileResult[],
  dismissed: ReadonlySet<string>,
  matchKeys: ReadonlyMap<FieldMatch, string>,
): FileResult[] {
  if (dismissed.size === 0) {
    return [...files];
  }
  return files.flatMap((file) => {
    if (dismissed.has(fileIdOf(file))) {
      return [];
    }
    const matches = file.matches.filter((match) => !dismissed.has(matchKeys.get(match) ?? ""));
    if (matches.length === 0) {
      return [];
    }
    return [matches.length === file.matches.length ? file : { ...file, matches }];
  });
}

function buildRows(
  files: readonly FileResult[],
  folders: readonly SearchFolder[],
  collapsed: ReadonlySet<string>,
  layout: ResultLayout,
  matchKeys: ReadonlyMap<FieldMatch, string>,
): Row[] {
  return layout === "tree"
    ? buildTreeRows(files, folders, collapsed, matchKeys)
    : buildListRows(files, collapsed, matchKeys);
}

function buildListRows(
  files: readonly FileResult[],
  collapsed: ReadonlySet<string>,
  matchKeys: ReadonlyMap<FieldMatch, string>,
): Row[] {
  const rows: Row[] = [];
  for (const file of files) {
    pushFile(rows, file, 0, null, collapsed, matchKeys);
  }
  return rows;
}

interface FolderNode {
  id: string;
  name: string;
  folders: Map<string, FolderNode>;
  files: FileResult[];
}

/**
 * The results in their folders: each folder's subfolders by name, then its files in the order the
 * results are sorted. The workspace's folders are rows only when it has more than one.
 */
function buildTreeRows(
  files: readonly FileResult[],
  folders: readonly SearchFolder[],
  collapsed: ReadonlySet<string>,
  matchKeys: ReadonlyMap<FieldMatch, string>,
): Row[] {
  const roots = new Map<string, FolderNode>();
  for (const file of files) {
    let root = roots.get(file.folderId);
    if (root === undefined) {
      const name = folders.find((folder) => folder.id === file.folderId)?.name ?? "";
      root = { id: `${file.folderId}\u0000`, name, folders: new Map(), files: [] };
      roots.set(file.folderId, root);
    }
    let node = root;
    const segments = file.path.split("/").slice(0, -1);
    segments.forEach((segment, index) => {
      let child = node.folders.get(segment);
      if (child === undefined) {
        child = {
          id: `${file.folderId}\u0000${segments.slice(0, index + 1).join("/")}/`,
          name: segment,
          folders: new Map(),
          files: [],
        };
        node.folders.set(segment, child);
      }
      node = child;
    });
    node.files.push(file);
  }

  const rows: Row[] = [];
  const pushContents = (node: FolderNode, depth: number, parentId: string | null) => {
    const subfolders = [...node.folders.values()].toSorted((a, b) => a.name.localeCompare(b.name));
    for (const folder of subfolders) {
      pushFolder(folder, depth, parentId);
    }
    for (const file of node.files) {
      pushFile(rows, file, depth, parentId, collapsed, matchKeys);
    }
  };
  const pushFolder = (node: FolderNode, depth: number, parentId: string | null) => {
    const isCollapsed = collapsed.has(node.id);
    rows.push({ kind: "folder", id: node.id, depth, parentId, name: node.name, isCollapsed });
    if (!isCollapsed) {
      pushContents(node, depth + 1, node.id);
    }
  };
  const ordered = folders.flatMap((folder) => {
    const root = roots.get(folder.id);
    return root === undefined ? [] : [root];
  });
  for (const root of ordered) {
    if (folders.length > 1) {
      pushFolder(root, 0, null);
    } else {
      pushContents(root, 0, null);
    }
  }
  return rows;
}

/**
 * Where each row starts in the list. Space sets the groups apart: in the list layout, each file after the
 * first has it above it, and in the tree, each top-level row after the first.
 */
function rowTops(rows: readonly Row[], layout: ResultLayout): number[] {
  const tops: number[] = [];
  let top = 0;
  rows.forEach((row, index) => {
    if (index > 0 && (layout === "list" ? row.kind === "file" : row.depth === 0)) {
      top += FILE_GAP_PX;
    }
    tops.push(top);
    top += ROW_PX;
  });
  return tops;
}

/** The first row whose bottom lies below `offset`. */
function firstRowBelow(tops: readonly number[], offset: number): number {
  let low = 0;
  let high = tops.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if ((tops[middle] ?? 0) + ROW_PX <= offset) {
      low = middle + 1;
    } else {
      high = middle;
    }
  }
  return low;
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
  tops: readonly number[];
  layout: ResultLayout;
  folders: readonly SearchFolder[];
  highlightedIndex: number;
  /** The rows Ctrl+click and Shift+click selected; while it is empty, the highlighted row is the selected one. */
  selected: ReadonlySet<string>;
  /** What each match becomes while the replace row shows; null while it doesn't. */
  replacer: Replacer | null;
  /** Why Replace All left a file as it was, by file id. */
  skipReasons: ReadonlyMap<string, string>;
  onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => void;
  onRowClick: (row: Row, index: number, event: MouseEvent) => void;
  onToggle: (id: string) => void;
  onDismiss: (row: Row, index: number) => void;
}

/** The results, of which only the rows on screen are drawn, since a search can list 10,000 matches. */
function ResultList({
  listRef,
  rows,
  tops,
  layout,
  folders,
  highlightedIndex,
  selected,
  replacer,
  skipReasons,
  onKeyDown,
  onRowClick,
  onToggle,
  onDismiss,
}: ResultListProps) {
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

  const first = Math.max(0, firstRowBelow(tops, scrollTop) - OVERSCAN_ROWS);
  const visibleCount = height > 0 ? Math.ceil(height / ROW_PX) + 2 * OVERSCAN_ROWS : UNMEASURED_ROWS;
  const shown = rows.slice(first, first + visibleCount);
  const folderNames = new Map(folders.map((folder) => [folder.id, folder.name]));
  const totalHeight = rows.length === 0 ? 0 : (tops.at(-1) ?? 0) + ROW_PX;

  return (
    <div
      ref={listRef}
      role="tree"
      aria-label={t("search.results")}
      tabIndex={rows.length > 0 ? 0 : -1}
      aria-multiselectable="true"
      aria-activedescendant={highlightedIndex >= 0 ? `${idPrefix}-${highlightedIndex}` : undefined}
      onKeyDown={onKeyDown}
      onScroll={(event: UIEvent<HTMLDivElement>) => setScrollTop(event.currentTarget.scrollTop)}
      className="relative min-h-0 flex-1 overflow-y-auto pr-2.5 pb-2 pl-1 focus-visible:outline-none"
    >
      <div style={{ height: totalHeight }} className="relative">
        {shown.map((row, offset) => {
          const index = first + offset;
          const isHighlighted = index === highlightedIndex;
          const isSelected = selected.size > 0 ? selected.has(row.id) : isHighlighted;
          // While rows are selected with the pointer, a ring marks the one the keys are on.
          const isRinged = isHighlighted && selected.size > 0;
          return (
            // A row takes no focus, so a click leaves it on the tree, which takes the keys and points at its
            // row with aria-activedescendant; a focused row would lose focus once scrolled out and unmounted.
            // oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/interactive-supports-focus -- as above
            <div
              key={row.id}
              id={`${idPrefix}-${index}`}
              role="treeitem"
              aria-level={row.depth + 1}
              aria-expanded={row.kind === "match" ? undefined : !row.isCollapsed}
              aria-selected={isSelected}
              onMouseDown={(event) => {
                // Shift+click would select the rows' text. Focus goes to the tree, which takes the keys, as it
                // would without Shift.
                if (event.shiftKey) {
                  event.preventDefault();
                  listRef.current?.focus();
                }
              }}
              onClick={(event) => onRowClick(row, index, event)}
              style={{ top: tops[index], height: ROW_PX, paddingLeft: rowIndent(row) }}
              className={`group absolute inset-x-0 flex cursor-pointer items-center gap-1.5 rounded-md pr-2 text-[13px] leading-5 ${
                isSelected ? "bg-selected text-text-strong" : "text-text hover:bg-hover"
              } ${isRinged ? "ring-1 ring-[var(--focus-ring)] ring-inset" : ""}`}
            >
              {row.kind === "folder" && <FolderRow row={row} onToggle={onToggle} />}
              {row.kind === "file" && (
                <FileRow
                  row={row}
                  folderName={folders.length > 1 ? (folderNames.get(row.file.folderId) ?? "") : ""}
                  isLocationShown={layout === "list"}
                  isHighlighted={isHighlighted}
                  skipReason={skipReasons.get(row.id)}
                  onToggle={onToggle}
                />
              )}
              {row.kind === "match" && <MatchRow match={row.match} replacer={replacer} />}
              {row.kind !== "folder" && (
                <DismissButton isHighlighted={isHighlighted} onDismiss={() => onDismiss(row, index)} />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** A row's indent: a match lines up under its file's name, one level in from the file's chevron. */
function rowIndent(row: Row): number {
  return (row.kind === "match" ? row.depth - 1 : row.depth) * INDENT_PX;
}

function Chevron({ id, isCollapsed, onToggle }: { id: string; isCollapsed: boolean; onToggle: (id: string) => void }) {
  return (
    <button
      type="button"
      tabIndex={-1}
      aria-hidden="true"
      // Focus stays on the tree, which points at its rows, rather than on a button screen readers don't see.
      onMouseDown={(event) => event.preventDefault()}
      onClick={(event) => {
        event.stopPropagation();
        onToggle(id);
      }}
      className="text-text-faint flex size-5 flex-none items-center justify-center"
    >
      <span className={`flex transition-transform duration-100 ${isCollapsed ? "" : "rotate-90"}`}>
        <i className="ic-chevron-right text-sm" aria-hidden="true" />
      </span>
    </button>
  );
}

/**
 * A row's X, shown while the pointer rests on the row or the keyboard highlights it; Delete does the
 * same from the keyboard. Like the chevron, it takes no focus and is hidden from assistive technology,
 * since the tree takes the keys and points at its rows.
 */
function DismissButton({ isHighlighted, onDismiss }: { isHighlighted: boolean; onDismiss: () => void }) {
  return (
    <button
      type="button"
      tabIndex={-1}
      aria-hidden="true"
      aria-label={t("search.dismiss")}
      onMouseDown={(event) => event.preventDefault()}
      onClick={(event) => {
        event.stopPropagation();
        onDismiss();
      }}
      className={`icon-button ml-auto size-5 flex-none rounded text-[13px] ${
        isHighlighted ? "flex" : "hidden group-hover:flex"
      }`}
    >
      <i className="ic-x" aria-hidden="true" />
    </button>
  );
}

function FolderRow({ row, onToggle }: { row: Extract<Row, { kind: "folder" }>; onToggle: (id: string) => void }) {
  return (
    <>
      <Chevron id={row.id} isCollapsed={row.isCollapsed} onToggle={onToggle} />
      {row.isCollapsed ? (
        <i className="ic-folder text-text-faint flex-none text-sm" aria-hidden="true" />
      ) : (
        <i className="ic-folder-open text-text-faint flex-none text-sm" aria-hidden="true" />
      )}
      <span className="min-w-0 truncate">{row.name}</span>
    </>
  );
}

function FileRow({
  row,
  folderName,
  isLocationShown,
  isHighlighted,
  skipReason,
  onToggle,
}: {
  row: Extract<Row, { kind: "file" }>;
  /** The workspace folder's name, which the location starts with when the workspace has more than one; else empty. */
  folderName: string;
  /** Whether the row names the file's folders, which the tree shows above it instead. */
  isLocationShown: boolean;
  /** Whether the row is highlighted, where the X takes the count's place. */
  isHighlighted: boolean;
  /** Why Replace All left the file as it was, if it did. */
  skipReason: string | undefined;
  onToggle: (id: string) => void;
}) {
  const { file } = row;
  const slash = file.path.lastIndexOf("/");
  const name = file.path.slice(slash + 1);
  const dot = name.lastIndexOf(".");
  const extension = dot > 0 ? name.slice(dot + 1).toLowerCase() : "";
  const location = isLocationShown
    ? [folderName, ...(slash > 0 ? file.path.slice(0, slash).split("/") : [])].filter(Boolean).join(" / ")
    : "";
  return (
    <>
      <Chevron id={row.id} isCollapsed={row.isCollapsed} onToggle={onToggle} />
      <FileIcon extension={extension} className="text-text-faint flex-none text-sm" />
      {/* The folders give way before the name, from their start, since the nearest folder tells files apart;
          the name shrinks only past the row's width. */}
      <span className="flex min-w-0 items-baseline overflow-hidden whitespace-nowrap">
        {/* The name and folders in the width Read-only leaves, so the name's own limit is that width. */}
        <span className="flex min-w-0 items-baseline overflow-hidden">
          <span className="max-w-full flex-none truncate font-medium">{name}</span>
          {location !== "" && (
            // Right to left only so the cut and its ellipsis fall at the start; the text inside stays left to right.
            <span className="text-text-faint ml-1.5 min-w-0 shrink-[100] overflow-hidden text-xs text-ellipsis [direction:rtl]">
              <span dir="ltr">{location}</span>
            </span>
          )}
        </span>
        {file.isReadOnly && <span className="text-text-faint ml-1.5 flex-none text-xs">{t("search.readOnly")}</span>}
        {skipReason !== undefined && <SkipReason reason={skipReason} />}
      </span>
      {/* A badge, so a column of counts reads as each file's tally rather than as numbered lines. The row's X
          takes its place while it shows, so the words for assistive technology sit outside it. */}
      <span
        aria-hidden="true"
        className={`bg-hover text-text-muted ml-auto h-4 min-w-4 flex-none items-center justify-center rounded-full px-1.5 text-[11px] leading-4 font-medium tabular-nums ${
          isHighlighted ? "hidden" : "flex group-hover:hidden"
        }`}
      >
        {file.matches.length.toLocaleString()}
      </span>
      <span className="visually-hidden">{t("search.matchCount", { count: file.matches.length })}</span>
    </>
  );
}

function MatchRow({ match, replacer }: { match: FieldMatch; replacer: Replacer | null }) {
  const { text, from, to, isTrimmed } = match.preview;
  // The preview's line is what the row has of the match's line, which a regular expression runs on.
  const replaced = replacer !== null && isReplaceableMatch(match) ? replacer(text, from, text.slice(from, to)) : null;
  const label = fieldLabel(match.field);
  const line = match.location?.kind === "text" ? match.location.line : null;
  const before = `${isTrimmed ? "…" : ""}${text.slice(0, from)}`;
  const lead = before.trimEnd();
  // When the line doesn't fit, the text after the match gives way first: it takes only the room the
  // rest leaves. Then the text before it gives way, cut from its start, so the match stays in view.
  // The match itself shrinks only past the row's width,
  // since a fraction of a pixel less shows its ellipsis. The parts are hidden from assistive
  // technology, which reads the line once, whole: a name built from the parts drops the space kept in
  // a part of its own.
  return (
    <>
      {/* The line number, in the width of the chevron and the file's icon, so the text lines up under the file's name. */}
      <span aria-hidden="true" className="text-text-faint w-10 flex-none text-right text-[11px] tabular-nums">
        {line?.toLocaleString()}
      </span>
      <span aria-hidden="true" className="flex min-w-0 items-baseline overflow-hidden whitespace-pre">
        {label !== null && <span className="text-text-faint mr-1.5 flex-none text-xs">{label}</span>}
        {/* The line in the width the label leaves, so the match's own limit is that width and not the row's. */}
        <span className="text-text-secondary flex min-w-0 items-baseline overflow-hidden">
          {lead !== "" && (
            // Right to left only so the cut and its ellipsis fall at the start; the text inside stays left to right.
            <span className="min-w-0 overflow-hidden text-ellipsis [direction:rtl]">
              <span dir="ltr">{lead}</span>
            </span>
          )}
          {/* Outside the right-to-left part, whose line-end spaces the bidi rules would move to its far side. */}
          {before.length > lead.length && <span className="flex-none">{before.slice(lead.length)}</span>}
          {replaced === null ? (
            <mark className="bg-highlight text-text-strong max-w-full flex-none overflow-hidden rounded-[2px] text-ellipsis">
              {text.slice(from, to)}
            </mark>
          ) : (
            // The match struck through, then what it becomes, so the change is seen before it is made.
            <span className="flex max-w-full min-w-0 flex-none items-baseline overflow-hidden">
              <del className="text-text-faint min-w-0 flex-none overflow-hidden text-ellipsis">
                {text.slice(from, to)}
              </del>
              {replaced !== "" && (
                <ins className="bg-highlight text-text-strong min-w-0 overflow-hidden rounded-[2px] text-ellipsis no-underline">
                  {replaced}
                </ins>
              )}
            </span>
          )}
          <span className="min-w-0 flex-1 basis-0 overflow-hidden text-ellipsis">{text.slice(to)}</span>
        </span>
      </span>
      <span className="visually-hidden">
        {replaced === null
          ? `${label === null ? "" : `${label} `}${before}${text.slice(from)}`
          : t("search.replace.preview", {
              line: `${label === null ? "" : `${label} `}${before}${text.slice(from)}`,
              match: text.slice(from, to),
              replacement: replaced,
            })}
      </span>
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
  const items: MenuEntry[] = SORT_KEYS.filter((key) => key !== "created" || canTellCreated).map((key) => ({
    label: labels[key],
    selected: sort.key === key,
    onSelect: () => onChange({ ...sort, key }),
  }));
  // Names run from A in their own order, and every other key from the largest, newest, or most.
  const isAscending = (sort.key === "name") !== sort.isReversed;
  return (
    <>
      {/* The order's direction is its own toggle, so the menu holds only the keys, one of which is chosen. */}
      <div className="-mr-1.5 flex flex-none items-center">
        <ToggleButton
          label={t("search.reverse")}
          pressed={sort.isReversed}
          onClick={() => onChange({ ...sort, isReversed: !sort.isReversed })}
          icon={
            isAscending ? (
              <i className="ic-arrow-down-narrow-wide" aria-hidden="true" />
            ) : (
              <i className="ic-arrow-down-wide-narrow" aria-hidden="true" />
            )
          }
        />
        <button
          ref={setButton}
          type="button"
          aria-label={`${t("search.sort")}: ${labels[sort.key]}`}
          aria-haspopup="menu"
          aria-expanded={anchor !== null}
          onClick={() => {
            if (anchor || !button) {
              setAnchor(null);
              return;
            }
            const rect = button.getBoundingClientRect();
            setAnchor({ x: rect.left, y: rect.bottom + MENU_GAP_PX });
          }}
          className="text-text-muted hover:bg-hover hover:text-text aria-expanded:bg-selected aria-expanded:text-text-strong flex h-6 flex-none items-center gap-0.5 rounded-md pr-1 pl-1.5 text-xs leading-[18px] transition-colors duration-100"
        >
          {labels[sort.key]}
          <i className="ic-chevron-down text-sm" aria-hidden="true" />
        </button>
      </div>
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

/** The chevron at the field's start that shows the replace row, turned while it shows. */
function ReplaceChevron({ isShown, onClick }: { isShown: boolean; onClick: () => void }) {
  const label = isShown ? t("findBar.hideReplace") : t("findBar.showReplace");
  return (
    <Tooltip text={label} position="bottom" className="flex flex-none">
      {(bubbleId) => (
        <button
          type="button"
          onClick={onClick}
          aria-label={label}
          aria-expanded={isShown}
          aria-describedby={bubbleId}
          className="icon-button -ml-1 size-5 rounded text-[13px]"
        >
          <span className={`flex transition-transform duration-100 ${isShown ? "rotate-90" : ""}`}>
            <i className="ic-chevron-right" aria-hidden="true" />
          </span>
        </button>
      )}
    </Tooltip>
  );
}

/** Why Replace All left a file as it was; the whole text shows in a tooltip when the row cuts it. */
function SkipReason({ reason }: { reason: string }) {
  return (
    <Tooltip text={reason} position="bottom" className="ml-1.5 flex min-w-0 shrink-[200]">
      {() => <span className="text-text-faint min-w-0 truncate text-xs">{reason}</span>}
    </Tooltip>
  );
}

/** A sunk field with no border, its toggles inside its end, as the find bar's. */
const FIELD_CLASS =
  "input-group soft edgeless [--focus-ring-width:1px] w-full min-w-0 [--control-height:2rem] [--input-group-gap:2px] [--input-group-pad:0.375rem] [--ui-radius:6px]";

function ToggleButton({
  label,
  icon,
  pressed,
  disabled,
  isInField,
  onClick,
}: {
  label: string;
  icon: ReactNode;
  /** Whether a toggle is on; left out for a button that acts once. */
  pressed?: boolean;
  disabled?: boolean;
  /** Set for a button inside a field, whose corner is tighter so it nests in the field's. */
  isInField?: boolean;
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
          disabled={disabled}
          className={`icon-button size-6 text-[15px] ${isInField ? "rounded" : ""}`}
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
