import { describe, expect, it } from "vitest";

import { opensRaw } from "./viewers";

const NOTE = "---\ntitle: Trip\n---\nNotes";

describe("opensRaw", () => {
  it("opens a Markdown note with front matter raw when front matter is edited there", () => {
    expect(opensRaw("trip.md", NOTE, "raw")).toBe(true);
    expect(opensRaw("trip.markdown", NOTE, "raw")).toBe(true);
  });

  it.each([
    ["front matter shows as properties", "trip.md", NOTE, "properties"],
    ["front matter is hidden", "trip.md", NOTE, "hidden"],
    ["the note has no front matter", "trip.md", "# Trip", "raw"],
    ["the file is not Markdown", "trip.txt", NOTE, "raw"],
  ] as const)("keeps the default view when %s", (_case, name, content, frontMatter) => {
    expect(opensRaw(name, content, frontMatter)).toBe(false);
  });
});
