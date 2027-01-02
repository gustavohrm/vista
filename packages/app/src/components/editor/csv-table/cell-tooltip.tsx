import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

import { TOOLTIP_DELAY_MS, flipVertically, placeBubble } from "../../feedback/tooltip";

/** The most of a value the tooltip shows, in characters, before it ends with `…`. */
export const CELL_TOOLTIP_MAX_CHARS = 500;

/** The gap between a cell and its bubble, in pixels, as the shell's tooltips keep. */
const BUBBLE_GAP_PX = 6;

/** A value as the tooltip shows it: whole up to the limit, then cut with `…`. */
export function tooltipText(value: string): string {
  const characters = [...value];
  return characters.length > CELL_TOOLTIP_MAX_CHARS
    ? `${characters.slice(0, CELL_TOOLTIP_MAX_CHARS).join("")}…`
    : value;
}

/** Whether a drawn cell shows less than its value: cut at its edge, or stopped at a line break. */
export function isCellCut(element: HTMLElement, value: string): boolean {
  return /\r|\n/.test(value) || element.scrollWidth > element.clientWidth;
}

interface ShownTip {
  text: string;
  anchor: DOMRect;
}

/**
 * One tooltip for the whole grid, rather than one per cell, which the grid draws by the hundred:
 * resting the pointer on a cut cell shows its whole value after the shell's tooltip delay.
 *
 * @returns The bubble to render, and the handlers the grid calls as the pointer enters and leaves cells.
 */
export function useCellTooltip(): {
  bubble: ReactNode;
  rest: (element: HTMLElement, value: string) => void;
  hide: () => void;
} {
  const [tip, setTip] = useState<ShownTip | null>(null);
  const [place, setPlace] = useState<{ left: number; top: number } | null>(null);
  const timerRef = useRef(0);
  const bubbleRef = useRef<HTMLSpanElement>(null);

  const hide = useCallback(() => {
    window.clearTimeout(timerRef.current);
    setTip(null);
    setPlace(null);
  }, []);

  const rest = useCallback(
    (element: HTMLElement, value: string) => {
      hide();
      timerRef.current = window.setTimeout(() => {
        if (element.isConnected && isCellCut(element, value)) {
          setTip({ text: tooltipText(value), anchor: element.getBoundingClientRect() });
        }
      }, TOOLTIP_DELAY_MS);
    },
    [hide],
  );

  useEffect(() => () => window.clearTimeout(timerRef.current), []);

  useLayoutEffect(() => {
    const bubble = bubbleRef.current;
    if (!tip || !bubble) {
      return;
    }
    const height = bubble.offsetHeight;
    const side = flipVertically("bottom", tip.anchor, height, window.innerHeight);
    setPlace({
      left: placeBubble(tip.anchor, bubble.offsetWidth, document.documentElement.clientWidth),
      top: side === "top" ? tip.anchor.top - BUBBLE_GAP_PX - height : tip.anchor.bottom + BUBBLE_GAP_PX,
    });
  }, [tip]);

  const bubble =
    tip &&
    createPortal(
      <span
        ref={bubbleRef}
        role="tooltip"
        style={place ?? { left: 0, top: 0, visibility: "hidden" }}
        className="bg-pop border-line-strong text-text-strong pointer-events-none fixed z-50 max-w-[min(32rem,calc(100vw-2rem))] rounded-md border px-2 py-0.5 text-xs leading-4 break-words whitespace-pre-wrap"
      >
        {tip.text}
      </span>,
      document.body,
    );

  return { bubble, rest, hide };
}
