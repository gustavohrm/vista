import type { KeyboardEvent, ReactNode, RefObject } from "react";

import { t } from "../../../i18n";
import { insertLineBreak } from "./line-break";

/** The most lines the cell bar's field grows to before it scrolls. */
const MAX_FIELD_LINES = 5;

interface CellBarProps {
  /** Where the active cell is, such as `Price · 4`. */
  location: string;
  /** The active cell's whole value, or the value being typed. */
  value: string;
  fieldRef: RefObject<HTMLTextAreaElement | null>;
  /** Called with each change to the field's text, which edits the active cell. */
  onInput: (value: string) => void;
  /** Writes the value, as `Enter` does. */
  onCommit: () => void;
  /** Puts the cell back as it was, as `Escape` does. */
  onCancel: () => void;
  /** Moves focus back to the grid, as `Shift+F6` does. */
  onLeave: () => void;
  /** Focus left the field for somewhere other than the grid's cell editor. */
  onBlur: (to: Element | null) => void;
  /** The buttons at the bar's right end, which act on the selection. */
  actions?: ReactNode;
}

/**
 * The bar above the table: where the active cell is, and its whole value in a field that grows to
 * five lines and then scrolls, where a value too long for its cell is read and edited. `Enter`
 * writes it, `Alt+Enter` adds a line break, `Escape` puts it back, and `Shift+F6` returns to the grid.
 *
 * @param props - CellBar properties.
 * @returns The cell bar.
 */
export function CellBar({
  location,
  value,
  fieldRef,
  onInput,
  onCommit,
  onCancel,
  onLeave,
  onBlur,
  actions,
}: CellBarProps) {
  const lines = Math.min(value.split(/\r\n|\r|\n/).length, MAX_FIELD_LINES);

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && event.altKey) {
      event.preventDefault();
      onInput(insertLineBreak(event.currentTarget));
    } else if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      onCommit();
    } else if (event.key === "Escape") {
      event.preventDefault();
      onCancel();
    } else if (event.key === "F6" && event.shiftKey) {
      event.preventDefault();
      onLeave();
    }
  };

  return (
    <div className="flex flex-none items-start gap-2 pr-1.5 pb-1.5 pl-1.5">
      <span
        className="text-text-muted h-7.5 w-32 flex-none truncate text-xs leading-7.5"
        aria-live="polite"
        data-cell-location
      >
        {location}
      </span>
      <textarea
        ref={fieldRef}
        value={value}
        rows={lines}
        spellCheck={false}
        aria-label={t("csv.cellValue", { location })}
        onChange={(event) => onInput(event.target.value)}
        onKeyDown={handleKeyDown}
        onBlur={(event) => onBlur(event.relatedTarget as Element | null)}
        className="border-line text-text min-h-7.5 min-w-0 flex-1 resize-none rounded-md border bg-transparent px-2 py-1 text-[13px] leading-5 outline-none focus-visible:ring-1 focus-visible:ring-[var(--focus-ring)]"
      />
      {/* The alignment and Wrap Text buttons go here, as the CSV table spec's "The cell bar" places them. */}
      <div data-cell-bar-actions className="flex h-7.5 flex-none items-center gap-0.5">
        {actions}
      </div>
    </div>
  );
}
