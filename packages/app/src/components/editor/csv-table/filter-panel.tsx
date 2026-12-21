import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";

import type { ColumnFilter } from "../../../domain/table";
import { t } from "../../../i18n";

interface FilterPanelProps {
  /** The column's name, which names the panel. */
  columnName: string;
  /** The column's distinct values, and whether they are all it holds. */
  values: readonly string[];
  isComplete: boolean;
  filter: ColumnFilter;
  onChange: (filter: ColumnFilter) => void;
  /** Closes the panel; focus goes back to the grid. */
  onClose: () => void;
  /** Where the panel opens, in the viewport: under the column's header. */
  x: number;
  y: number;
}

/** The panel's width, in pixels, which the viewport's edge pushes it in by. */
const PANEL_WIDTH_PX = 240;

/**
 * The panel **Filter…** opens under a column's header: a field that keeps the rows whose value
 * contains its text, ignoring case, and the column's distinct values, each with a checkbox, with
 * **Select All**. Each change applies at once. It closes on Escape, or on a pointer down outside it.
 */
export function FilterPanel({ columnName, values, isComplete, filter, onChange, onClose, x, y }: FilterPanelProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const fieldRef = useRef<HTMLInputElement>(null);
  const titleId = useId();
  const [left, setLeft] = useState(x);

  useLayoutEffect(() => {
    setLeft(Math.max(Math.min(x, window.innerWidth - PANEL_WIDTH_PX - 8), 8));
    fieldRef.current?.focus();
  }, [x]);

  useEffect(() => {
    const handlePointerDown = (event: PointerEvent) => {
      if (!panelRef.current?.contains(event.target as Node)) {
        onClose();
      }
    };
    document.addEventListener("pointerdown", handlePointerDown, true);
    return () => document.removeEventListener("pointerdown", handlePointerDown, true);
  }, [onClose]);

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      onClose();
    }
  };

  const allChecked = filter.hidden.size === 0;
  const someChecked = values.some((value) => !filter.hidden.has(value));
  const setChecked = (value: string, isChecked: boolean) => {
    const hidden = new Set(filter.hidden);
    if (isChecked) {
      hidden.delete(value);
    } else {
      hidden.add(value);
    }
    onChange({ ...filter, hidden });
  };

  return createPortal(
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- Escape anywhere in the popover closes it, as in a dialog
    <div
      ref={panelRef}
      // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- a popover, not a modal; a native dialog would bring its own placement and borders to reset
      role="dialog"
      aria-labelledby={titleId}
      onKeyDown={handleKeyDown}
      style={{ left, top: y, width: PANEL_WIDTH_PX }}
      className="vista-pop card soft floating flat fixed z-50 flex max-h-[min(420px,calc(100vh-16px))] flex-col gap-2 p-2 text-[13px] leading-5 [--ui-radius-surface:8px]"
    >
      <h2 id={titleId} className="text-text-strong truncate px-1 font-semibold">
        {t("csv.filterPanel", { column: columnName })}
      </h2>
      <input
        ref={fieldRef}
        type="search"
        value={filter.contains}
        placeholder={t("csv.filterContains")}
        aria-label={t("csv.filterContains")}
        spellCheck={false}
        onChange={(event) => onChange({ ...filter, contains: event.target.value })}
        className="ipt sm soft text-[13px] [--ui-radius:6px]"
      />
      <label className="hover:bg-hover flex h-7 flex-none cursor-pointer items-center gap-2 rounded-md px-1">
        <input
          type="checkbox"
          checked={allChecked}
          ref={(input) => {
            if (input) {
              input.indeterminate = !allChecked && someChecked;
            }
          }}
          onChange={(event) => onChange({ ...filter, hidden: event.target.checked ? new Set() : new Set(values) })}
          className="checkbox flex-none"
        />
        <span className="min-w-0 truncate">{t("csv.filterSelectAll")}</span>
      </label>
      <ul aria-label={t("csv.filterPanel", { column: columnName })} className="flex min-h-0 flex-col overflow-y-auto">
        {values.map((value) => (
          <li key={value}>
            <label className="hover:bg-hover flex h-7 cursor-pointer items-center gap-2 rounded-md px-1">
              <input
                type="checkbox"
                checked={!filter.hidden.has(value)}
                onChange={(event) => setChecked(value, event.target.checked)}
                className="checkbox flex-none"
              />
              <span className={`min-w-0 truncate ${value === "" ? "text-text-muted" : ""}`}>
                {value === "" ? t("csv.filterEmptyValue") : value}
              </span>
            </label>
          </li>
        ))}
      </ul>
      {!isComplete && (
        <p className="text-text-muted px-1 text-xs">{t("csv.filterTruncated", { count: values.length })}</p>
      )}
    </div>,
    document.body,
  );
}
