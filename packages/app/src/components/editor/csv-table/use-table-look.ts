import { useCallback, useEffect, useRef, useState } from "react";

import { EMPTY_LOOK, remapLook, type LineMaps, type TableLook } from "../../../domain/table";
import type { TableStore } from "../../../state/tables";
import type { TableSession } from "./table-session";

/** A table's look as it is changed: the look shown, and the functions that change it. */
export interface TableLookState {
  look: TableLook;
  /**
   * Changes the look and keeps it on the device. A draft, such as a column's width while its edge is
   * dragged, shows without being kept, until a change that isn't one.
   */
  update: (change: (look: TableLook) => TableLook, options?: { isDraft?: boolean }) => void;
  /** Moves what is kept with the rows and columns an edit moved. */
  follow: (lines: LineMaps) => void;
}

/**
 * Holds a CSV file's alignments, widths, and wrapped columns, read from the device's store when the
 * table opens and written back on each change. Without a store, or when it fails, the changes still
 * apply until the tab closes.
 *
 * @param store - The device's store of tables' looks.
 * @param options - `storeKey` is the file's key in the store, which follows a rename; `session` holds
 *   the look between one showing of the tab's table and the next.
 */
export function useTableLook(
  store: TableStore | undefined,
  { storeKey, session }: { storeKey: string | undefined; session: TableSession },
): TableLookState {
  const [look, setLook] = useState<TableLook>(
    () => session.look ?? (store && storeKey ? store.read(storeKey) : EMPTY_LOOK),
  );
  const lookRef = useRef(look);
  const keyRef = useRef(storeKey);
  keyRef.current = storeKey;
  useEffect(() => {
    session.look = look;
  }, [session, look]);

  const update = useCallback(
    (change: (look: TableLook) => TableLook, options?: { isDraft?: boolean }) => {
      const next = change(lookRef.current);
      const key = keyRef.current;
      if (!options?.isDraft && store && key) {
        store.write(key, next);
      }
      if (next !== lookRef.current) {
        lookRef.current = next;
        setLook(next);
      }
    },
    [store],
  );

  const follow = useCallback((lines: LineMaps) => update((current) => remapLook(current, lines)), [update]);

  return { look, update, follow };
}
