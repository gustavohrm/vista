import type { TableLook } from "../../../domain/table";
import type { TableModel } from "./use-csv-table";
import type { TableFilterState } from "./use-table-filter";

/**
 * What a tab's table keeps while another tab, or the tab's raw view, shows in its place: its
 * selection and history, filters, look, and scroll position. The table writes to it as they change,
 * and reads it when it shows again.
 */
export interface TableSession {
  model?: TableModel;
  filter?: TableFilterState;
  look?: TableLook;
  scroll?: { top: number; left: number };
}
