/** An action of the CSV table's **Table** commands, applied to the table shown and its selection. */
export type TableAction =
  | "insertRowAbove"
  | "insertRowBelow"
  | "insertColumnLeft"
  | "insertColumnRight"
  | "deleteRows"
  | "deleteColumns"
  | "sortAscending"
  | "sortDescending"
  | "filter"
  | "clearAllFilters"
  | "alignLeft"
  | "alignCenter"
  | "alignRight"
  | "wrapText";

/** The Table commands, in the order the palette lists them. */
export const TABLE_ACTIONS: readonly TableAction[] = [
  "insertRowAbove",
  "insertRowBelow",
  "insertColumnLeft",
  "insertColumnRight",
  "deleteRows",
  "deleteColumns",
  "sortAscending",
  "sortDescending",
  "filter",
  "clearAllFilters",
  "alignLeft",
  "alignCenter",
  "alignRight",
  "wrapText",
];

type TableHandler = (action: TableAction) => void;

let shownHandler: TableHandler | null = null;

/**
 * Lets the CSV table shown run the Table commands. One table shows at a time, so the last one
 * registered is the one they reach.
 *
 * @param handler - Runs an action on the table's selection.
 * @returns A function that removes the handler.
 */
export function registerTableHandler(handler: TableHandler): () => void {
  shownHandler = handler;
  return () => {
    if (shownHandler === handler) {
      shownHandler = null;
    }
  };
}

/**
 * Runs a Table command on the table shown.
 *
 * @returns False when no table is shown.
 */
export function runTableAction(action: TableAction): boolean {
  if (!shownHandler) {
    return false;
  }
  shownHandler(action);
  return true;
}
