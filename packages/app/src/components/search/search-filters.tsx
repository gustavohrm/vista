import { useEffect, useId, useMemo, useState, type ReactNode } from "react";

import type { SupportedFileKind } from "../../domain/file-types";
import { rankFiles } from "../../domain/goto";
import { getFilterText, getFilterValues, joinFilterValues, setFilterText } from "../../domain/search/filter-text";
import { normalizeType } from "../../domain/search/query";
import { SEARCHABLE_KINDS } from "../../domain/search/readers";
import { t } from "../../i18n";

/** The filters the panel sets; a dot on its button marks that one is set while it is hidden. */
const PANEL_KEYS = ["in", "type", "modified", "created", "size"] as const;

/** The panel's ranges of time, as each is written. */
const TIME_PRESETS = ["today", "<7d", "<30d", "<1y"] as const;
/** A date the user picks, written `>2026-01-15`: changed after that day. */
const AFTER_DATE = /^>(\d{4}-\d{2}-\d{2})$/u;
/** A size the panel can show: one bound, in kilobytes, megabytes, or gigabytes. */
const PANEL_SIZE = /^([<>])(\d+(?:\.\d+)?)(kb|mb|gb)$/u;
const SIZE_UNITS = ["kb", "mb", "gb"] as const;
/** The size a bound starts at when it is chosen before a number is typed. */
const DEFAULT_SIZE = { amount: "1", unit: "mb" } as const;
/** Choice values that no filter value takes. */
const CHOICE_ANY = "";
const CHOICE_AFTER = "after";
const CHOICE_TYPED = "typed";

/**
 * How many of the filters the panel shows the query sets, counting each key once.
 *
 * @param text - The search field's text.
 * @returns The count the Filters button shows.
 */
export function countPanelFilters(text: string): number {
  return PANEL_KEYS.filter((key) => getFilterText(text, key) !== null).length;
}

interface SearchFiltersProps {
  /** The panel's id, which the Filters button controls. */
  id: string;
  /** The search field's text, the one source of the query. */
  text: string;
  /** Writes the field's text, as the panel's controls change it. */
  onTextChange: (text: string) => void;
  /** The workspace's folders and their subfolders, as `Work` and `Work/notes/drafts`. */
  folderPaths: readonly string[];
  /** Whether the host reports when files were created, which **Created** needs. */
  canTellCreated: boolean;
}

/**
 * The Filters panel, as `docs/specs/search.md`, "Filters", describes: folders, type, modified,
 * size, and, where the host tells it, created. Every control reads its state from the field's text
 * and writes its filter back there, so the two never disagree.
 *
 * @param props - SearchFilters properties.
 * @returns The panel.
 */
export function SearchFilters({ id, text, onTextChange, folderPaths, canTellCreated }: SearchFiltersProps) {
  const setFilter = (key: string, value: string | null) => onTextChange(setFilterText(text, key, value));
  const setValues = (key: string, values: readonly string[]) =>
    setFilter(key, values.length === 0 ? null : joinFilterValues(values));

  return (
    <div id={id} className="flex flex-col gap-2.5 text-[13px]">
      <FolderFilter text={text} folderPaths={folderPaths} onChange={(values) => setValues("in", values)} />
      <TypeFilter text={text} onChange={(values) => setValues("type", values)} />
      <TimeFilter
        label={t("search.filters.modified")}
        value={getFilterText(text, "modified")}
        onChange={(value) => setFilter("modified", value)}
      />
      <SizeFilter value={getFilterText(text, "size")} onChange={(value) => setFilter("size", value)} />
      {canTellCreated && (
        <TimeFilter
          label={t("search.filters.created")}
          value={getFilterText(text, "created")}
          onChange={(value) => setFilter("created", value)}
        />
      )}
    </div>
  );
}

/** A filter's controls under its name, which a control without a label of its own takes as its name. */
function FilterGroup({ label, labelId, children }: { label: string; labelId?: string; children: ReactNode }) {
  return (
    <fieldset className="m-0 flex min-w-0 flex-col gap-1 border-0 p-0">
      <legend id={labelId} className="text-text-muted mb-1 p-0 text-xs leading-[18px] font-semibold">
        {label}
      </legend>
      {children}
    </fieldset>
  );
}

/** Whether an `in:` value names this folder, as the index matches it: without case or outer slashes. */
const sameFolder = (value: string, path: string) =>
  value.replace(/^\/+|\/+$/gu, "").toLowerCase() === path.toLowerCase();

function FolderFilter({
  text,
  folderPaths,
  onChange,
}: {
  text: string;
  folderPaths: readonly string[];
  onChange: (values: string[]) => void;
}) {
  const [query, setQuery] = useState("");
  const values = getFilterValues(text, "in");
  const shown = useMemo(() => rankFiles(folderPaths, query).map((match) => match.path), [folderPaths, query]);

  const toggle = (path: string, isChosen: boolean) =>
    onChange(isChosen ? [...values, path] : values.filter((value) => !sameFolder(value, path)));

  return (
    <FilterGroup label={t("search.filters.folders")}>
      <input
        type="text"
        aria-label={t("search.filters.filterFolders")}
        value={query}
        placeholder={t("search.filters.filterFolders")}
        onChange={(event) => setQuery(event.target.value)}
        className="ipt sm soft edgeless text-[13px] [--ui-radius:4px]"
      />
      {shown.length > 0 && (
        <ul className="flex max-h-36 flex-col overflow-y-auto">
          {shown.map((path) => (
            <li key={path}>
              <CheckRow
                label={path.replaceAll("/", " / ")}
                checked={values.some((value) => sameFolder(value, path))}
                onChange={(checked) => toggle(path, checked)}
                isPath
              />
            </li>
          ))}
        </ul>
      )}
    </FilterGroup>
  );
}

function TypeFilter({ text, onChange }: { text: string; onChange: (values: string[]) => void }) {
  const values = getFilterValues(text, "type");
  const labels: Partial<Record<SupportedFileKind, string>> = {
    markdown: t("search.filters.kinds.markdown"),
    csv: t("search.filters.kinds.csv"),
    text: t("search.filters.kinds.text"),
  };
  const toggle = (kind: string, isChosen: boolean) =>
    onChange(isChosen ? [...values, kind] : values.filter((value) => normalizeType(value) !== kind));
  return (
    <FilterGroup label={t("search.filters.type")}>
      <div className="flex flex-col">
        {SEARCHABLE_KINDS.map((kind) => (
          <CheckRow
            key={kind}
            label={labels[kind] ?? kind}
            checked={values.some((value) => normalizeType(value) === kind)}
            onChange={(checked) => toggle(kind, checked)}
          />
        ))}
      </div>
    </FilterGroup>
  );
}

function CheckRow({
  label,
  checked,
  onChange,
  isPath = false,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** Cut from its start when it doesn't fit, since a path's last folder tells it from its siblings. */
  isPath?: boolean;
}) {
  return (
    <label className="hover:bg-hover flex h-[26px] cursor-pointer items-center gap-2 rounded-md px-1 leading-5">
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="checkbox flex-none"
      />
      {isPath ? (
        // Right to left only so the cut and its ellipsis fall at the start; the text inside stays left to right.
        <span className="min-w-0 truncate [direction:rtl]">
          <span dir="ltr">{label}</span>
        </span>
      ) : (
        <span className="min-w-0 truncate">{label}</span>
      )}
    </label>
  );
}

/** Today in local time, as a date field writes it. */
function todayText(): string {
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function TimeFilter({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string | null;
  onChange: (value: string | null) => void;
}) {
  const labelId = useId();
  const lower = value?.toLowerCase() ?? null;
  const date = lower === null ? null : (AFTER_DATE.exec(lower)?.[1] ?? null);
  const choice =
    lower === null
      ? CHOICE_ANY
      : (TIME_PRESETS as readonly string[]).includes(lower)
        ? lower
        : date !== null
          ? CHOICE_AFTER
          : CHOICE_TYPED;
  const presetLabels: Record<(typeof TIME_PRESETS)[number], string> = {
    today: t("search.filters.today"),
    "<7d": t("search.filters.past7Days"),
    "<30d": t("search.filters.past30Days"),
    "<1y": t("search.filters.pastYear"),
  };
  return (
    <FilterGroup label={label} labelId={labelId}>
      <select
        aria-labelledby={labelId}
        value={choice}
        onChange={(event) => {
          const next = event.target.value;
          onChange(next === CHOICE_ANY ? null : next === CHOICE_AFTER ? `>${date ?? todayText()}` : next);
        }}
        className="select sm soft edgeless text-[13px] [--ui-radius:4px]"
      >
        <option value={CHOICE_ANY}>{t("search.filters.anyTime")}</option>
        {TIME_PRESETS.map((preset) => (
          <option key={preset} value={preset}>
            {presetLabels[preset]}
          </option>
        ))}
        <option value={CHOICE_AFTER}>{t("search.filters.afterDate")}</option>
        {choice === CHOICE_TYPED && <option value={CHOICE_TYPED}>{value}</option>}
      </select>
      {date !== null && (
        <input
          type="date"
          aria-label={t("search.filters.date", { filter: label })}
          value={date}
          onChange={(event) => {
            // A cleared date field keeps the date the query has.
            if (event.target.value !== "") {
              onChange(`>${event.target.value}`);
            }
          }}
          className="ipt sm soft edgeless text-[13px] [--ui-radius:4px]"
        />
      )}
    </FilterGroup>
  );
}

function SizeFilter({ value, onChange }: { value: string | null; onChange: (value: string | null) => void }) {
  const labelId = useId();
  const size = value === null ? null : PANEL_SIZE.exec(value.toLowerCase());
  const bound = value === null ? CHOICE_ANY : size ? size[1]! : CHOICE_TYPED;
  const amount = size?.[2] ?? DEFAULT_SIZE.amount;
  const unit = size?.[3] ?? DEFAULT_SIZE.unit;
  // The number as typed, which may be empty or unfinished while the query keeps the last one that reads.
  const [draft, setDraft] = useState(amount);
  useEffect(() => {
    setDraft((previous) => (Number(previous) === Number(amount) ? previous : amount));
  }, [amount]);

  const write = (nextBound: string, nextAmount: string, nextUnit: string) =>
    onChange(`${nextBound}${nextAmount}${nextUnit}`);
  const unitLabels: Record<(typeof SIZE_UNITS)[number], string> = { kb: "KB", mb: "MB", gb: "GB" };

  return (
    <FilterGroup label={t("search.filters.size")} labelId={labelId}>
      <select
        aria-labelledby={labelId}
        value={bound}
        onChange={(event) => {
          const next = event.target.value;
          if (next === CHOICE_ANY) {
            onChange(null);
          } else if (next !== CHOICE_TYPED) {
            write(next, amount, unit);
          }
        }}
        className="select sm soft edgeless text-[13px] [--ui-radius:4px]"
      >
        <option value={CHOICE_ANY}>{t("search.filters.anySize")}</option>
        <option value=">">{t("search.filters.largerThan")}</option>
        <option value="<">{t("search.filters.smallerThan")}</option>
        {bound === CHOICE_TYPED && <option value={CHOICE_TYPED}>{value}</option>}
      </select>
      {size && (
        <div className="flex gap-1">
          <input
            type="number"
            min="0"
            step="any"
            inputMode="decimal"
            aria-label={t("search.filters.sizeAmount")}
            value={draft}
            onChange={(event) => {
              setDraft(event.target.value);
              if (/^\d+(?:\.\d+)?$/u.test(event.target.value)) {
                write(size[1]!, event.target.value, unit);
              }
            }}
            className="ipt sm soft edgeless min-w-0 flex-1 text-[13px] [--ui-radius:4px]"
          />
          <select
            aria-label={t("search.filters.sizeUnit")}
            value={unit}
            onChange={(event) => write(size[1]!, amount, event.target.value)}
            className="select sm soft edgeless w-20 flex-none text-[13px] [--ui-radius:4px]"
          >
            {SIZE_UNITS.map((option) => (
              <option key={option} value={option}>
                {unitLabels[option]}
              </option>
            ))}
          </select>
        </div>
      )}
    </FilterGroup>
  );
}
