import type { ReactNode } from "react";

import type { FormatActionId } from "./actions";

/**
 * Each action's icon, as its menu item and its button show it. Each class is a literal, so the icon
 * build finds it and inlines its SVG.
 */
export const FORMAT_ICONS: Readonly<Record<FormatActionId, ReactNode>> = {
  text: <i className="ic-pilcrow" aria-hidden="true" />,
  heading1: <i className="ic-heading-1" aria-hidden="true" />,
  heading2: <i className="ic-heading-2" aria-hidden="true" />,
  heading3: <i className="ic-heading-3" aria-hidden="true" />,
  bulletList: <i className="ic-list" aria-hidden="true" />,
  orderedList: <i className="ic-list-ordered" aria-hidden="true" />,
  taskList: <i className="ic-list-todo" aria-hidden="true" />,
  quote: <i className="ic-text-quote" aria-hidden="true" />,
  callout: <i className="ic-info" aria-hidden="true" />,
  toggle: <i className="ic-list-collapse" aria-hidden="true" />,
  codeBlock: <i className="ic-square-code" aria-hidden="true" />,
  mathBlock: <i className="ic-sigma" aria-hidden="true" />,
  table: <i className="ic-table" aria-hidden="true" />,
  image: <i className="ic-image" aria-hidden="true" />,
  divider: <i className="ic-minus" aria-hidden="true" />,
  footnote: <i className="ic-superscript" aria-hidden="true" />,
  duplicate: <i className="ic-copy" aria-hidden="true" />,
  moveUp: <i className="ic-arrow-up" aria-hidden="true" />,
  moveDown: <i className="ic-arrow-down" aria-hidden="true" />,
  delete: <i className="ic-trash-2" aria-hidden="true" />,
  bold: <i className="ic-bold" aria-hidden="true" />,
  italic: <i className="ic-italic" aria-hidden="true" />,
  strikethrough: <i className="ic-strikethrough" aria-hidden="true" />,
  inlineCode: <i className="ic-code" aria-hidden="true" />,
  inlineMath: <i className="ic-sigma" aria-hidden="true" />,
  link: <i className="ic-link" aria-hidden="true" />,
};
