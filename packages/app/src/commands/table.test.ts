import { describe, expect, it, vi } from "vitest";

import { registerTableHandler, runTableAction } from "./table";

describe("table commands", () => {
  it("reach the table registered last, and nothing once it is removed", () => {
    const first = vi.fn();
    const second = vi.fn();
    const removeFirst = registerTableHandler(first);
    const removeSecond = registerTableHandler(second);

    expect(runTableAction("sortAscending")).toBe(true);
    removeFirst();
    expect(runTableAction("wrapText")).toBe(true);
    removeSecond();

    expect(runTableAction("filter")).toBe(false);
    expect(first).not.toHaveBeenCalled();
    expect(second.mock.calls).toEqual([["sortAscending"], ["wrapText"]]);
  });
});
