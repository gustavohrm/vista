/**
 * The table's undo history: the states before each edit, and the states undone. It is generic over
 * what a state holds, so a new kind of edit is one more state to record, not a new kind of step.
 * A state is kept whole; the table's states share every record an edit didn't change, so a step costs
 * the records it touched, not the file.
 */
export interface TableHistory<State> {
  past: readonly State[];
  future: readonly State[];
}

/** How many edits the table can undo, by default. */
export const HISTORY_LIMIT = 100;

export function createHistory<State>(): TableHistory<State> {
  return { past: [], future: [] };
}

/**
 * Records an edit, given the state before it. What could be redone is dropped, and the oldest step
 * once there are more than `limit`.
 */
export function recordStep<State>(
  history: TableHistory<State>,
  before: State,
  limit: number = HISTORY_LIMIT,
): TableHistory<State> {
  return { past: [...history.past, before].slice(-limit), future: [] };
}

/**
 * Steps back one edit.
 *
 * @param current - The state now, which redo returns to.
 * @returns The state to show and the history after the step, or null when there is nothing to undo.
 */
export function undoStep<State>(
  history: TableHistory<State>,
  current: State,
): { state: State; history: TableHistory<State> } | null {
  const state = history.past.at(-1);
  if (state === undefined) {
    return null;
  }
  return { state, history: { past: history.past.slice(0, -1), future: [...history.future, current] } };
}

/**
 * Steps forward one undone edit.
 *
 * @param current - The state now, which undo returns to.
 * @returns The state to show and the history after the step, or null when there is nothing to redo.
 */
export function redoStep<State>(
  history: TableHistory<State>,
  current: State,
): { state: State; history: TableHistory<State> } | null {
  const state = history.future.at(-1);
  if (state === undefined) {
    return null;
  }
  return { state, history: { past: [...history.past, current], future: history.future.slice(0, -1) } };
}
