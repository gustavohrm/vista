import { useRef, type KeyboardEvent, type PointerEvent } from "react";

import { DEFAULT_LAYOUT_SETTINGS, MAX_EXPLORER_WIDTH, MIN_EXPLORER_WIDTH } from "../../domain/settings";
import { t } from "../../i18n";

/** How far each Left or Right arrow moves the edge. */
const KEY_STEP_PX = 16;
/** The share of the window the column never passes, so a window just past `md` keeps room for the document. */
const MAX_WINDOW_SHARE = 0.4;

/** The widest the column can be in the current window, never below the narrowest it can be. */
function maxWidth(): number {
  return Math.max(MIN_EXPLORER_WIDTH, Math.min(MAX_EXPLORER_WIDTH, Math.floor(window.innerWidth * MAX_WINDOW_SHARE)));
}

function clampWidth(width: number): number {
  return Math.min(maxWidth(), Math.max(MIN_EXPLORER_WIDTH, Math.round(width)));
}

interface ExplorerResizeHandleProps {
  /** The column's width as stored. */
  width: number;
  /** Called on every move of a drag, so the column follows the pointer. */
  onResize: (width: number) => void;
  /** Called with the width to keep, once a drag ends, an arrow moves the edge, or a double-click resets it. */
  onCommit: (width: number) => void;
}

/**
 * The explorer column's right edge, which a drag, the arrow keys, or a double-click resizes. Shown from `md` up,
 * where the column sits beside the document rather than over it.
 */
export function ExplorerResizeHandle({ width, onResize, onCommit }: ExplorerResizeHandleProps) {
  // A narrow window shows less than the stored width; the edge starts from, and announces, what is shown.
  // The handlers read it afresh, since the window can narrow without a render.
  const shownWidth = () => Math.min(width, maxWidth());
  const drag = useRef<{ startX: number; startWidth: number; width: number } | null>(null);

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) {
      return;
    }
    // Keeps the drag from selecting text in the document beside the column.
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    const startWidth = shownWidth();
    drag.current = { startX: event.clientX, startWidth, width: startWidth };
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!drag.current) {
      return;
    }
    drag.current.width = clampWidth(drag.current.startWidth + event.clientX - drag.current.startX);
    onResize(drag.current.width);
  };

  const endDrag = () => {
    if (!drag.current) {
      return;
    }
    const { width: final, startWidth } = drag.current;
    drag.current = null;
    if (final !== startWidth) {
      onCommit(final);
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = { ArrowLeft: -KEY_STEP_PX, ArrowRight: KEY_STEP_PX }[event.key];
    if (step === undefined) {
      return;
    }
    event.preventDefault();
    onCommit(clampWidth(shownWidth() + step));
  };

  return (
    <div
      // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- the WAI-ARIA window splitter: a focusable separator, moved with the arrow keys, that holds the line it shows, which an hr, a void element, cannot
      role="separator"
      aria-orientation="vertical"
      aria-label={t("sidebar.resize")}
      aria-valuenow={shownWidth()}
      aria-valuemin={MIN_EXPLORER_WIDTH}
      aria-valuemax={maxWidth()}
      // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- a separator with a value is the WAI-ARIA window splitter, which takes focus; oxlint 1.98 reads every separator as static
      tabIndex={0}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onKeyDown={handleKeyDown}
      onDoubleClick={() => onCommit(DEFAULT_LAYOUT_SETTINGS.explorerWidth)}
      // A strip wider than the pill it shows, inside the column's edge, so it is easy to catch.
      className="group absolute top-0 right-0 bottom-0 z-10 hidden w-2.5 cursor-col-resize touch-none items-center justify-center outline-none md:flex"
    >
      <span className="group-hover:bg-text-faint group-active:bg-text-muted h-8 w-1 rounded-full transition-colors duration-100 group-focus-visible:bg-(--focus-ring)" />
    </div>
  );
}
