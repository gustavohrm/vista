import { describe, expect, it } from "vitest";

import { createHistory, recordStep, redoStep, undoStep } from "./history";

describe("table history", () => {
  it("undoes back to the state before an edit, and redoes to the state after it", () => {
    const history = recordStep(createHistory<string>(), "before");

    const undone = undoStep(history, "after");
    expect(undone?.state).toBe("before");

    const redone = redoStep(undone!.history, "before");
    expect(redone?.state).toBe("after");
    expect(undoStep(redone!.history, "after")?.state).toBe("before");
  });

  it("has nothing to undo or redo when empty", () => {
    expect(undoStep(createHistory<string>(), "now")).toBeNull();
    expect(redoStep(createHistory<string>(), "now")).toBeNull();
  });

  it("drops what could be redone when a new edit is recorded", () => {
    const undone = undoStep(recordStep(createHistory<string>(), "a"), "b")!;

    const history = recordStep(undone.history, "a");

    expect(redoStep(history, "c")).toBeNull();
  });

  it("keeps at most the given number of steps, dropping the oldest", () => {
    let history = createHistory<number>();
    for (let step = 0; step < 5; step++) {
      history = recordStep(history, step, 3);
    }

    const states: number[] = [];
    let current = 5;
    for (let undone = undoStep(history, current); undone; undone = undoStep(undone.history, current)) {
      states.push(undone.state);
      current = undone.state;
    }
    expect(states).toEqual([4, 3, 2]);
  });
});
