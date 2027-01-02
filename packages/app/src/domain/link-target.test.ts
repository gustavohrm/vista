import { describe, expect, it } from "vitest";

import { headingSlugs, resolveLinkTarget } from "./link-target";

describe("resolveLinkTarget", () => {
  it.each(["https://example.com/a?b=1#c", "http://example.com", "mailto:someone@example.com", "HTTPS://EXAMPLE.COM"])(
    "opens %s as a web or mail link",
    (href) => {
      expect(resolveLinkTarget(href, "notes/today.md")).toEqual({ kind: "url", url: href });
    },
  );

  it("resolves a relative link from the note's folder, with the heading its fragment names", () => {
    expect(resolveLinkTarget("plans/next%20week.md#the-plan", "notes/today.md")).toEqual({
      kind: "file",
      path: "notes/plans/next week.md",
      fragment: "the-plan",
    });
  });

  it("resolves a link starting with / from the folder's root, dropping a query", () => {
    expect(resolveLinkTarget("/docs/guide.md?raw=1", "notes/today.md")).toEqual({
      kind: "file",
      path: "docs/guide.md",
      fragment: null,
    });
  });

  it("reads a link that is only a fragment as a heading in the same note", () => {
    expect(resolveLinkTarget("#caf%C3%A9", "notes/today.md")).toEqual({ kind: "heading", fragment: "café" });
  });

  it.each([
    ["a file: link", "file:///etc/passwd"],
    ["a script", "javascript:alert(1)"],
    ["a Windows drive path", "C:/notes/a.md"],
    ["a path that climbs out of the folder", "../../outside.md"],
    ["a link to another host without a scheme", "//example.com/a"],
    ["an empty link", "  "],
    ["an empty fragment", "#"],
  ])("offers nothing to open for %s", (_case, href) => {
    expect(resolveLinkTarget(href, "notes/today.md")).toEqual({ kind: "none" });
  });
});

describe("headingSlugs", () => {
  it("writes each heading as GitHub names its anchor", () => {
    expect(headingSlugs(["The Plan", "What's next?", "  Spaced  out "])).toEqual([
      "the-plan",
      "whats-next",
      "spaced--out",
    ]);
  });

  it("numbers a repeated heading's anchor, as GitHub does", () => {
    expect(headingSlugs(["Notes", "Notes", "Notes"])).toEqual(["notes", "notes-1", "notes-2"]);
  });

  it("keeps letters of any script", () => {
    expect(headingSlugs(["Café Ñandú"])).toEqual(["café-ñandú"]);
  });
});
