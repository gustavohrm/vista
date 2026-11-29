import { describe, expect, it } from "vitest";

import { getFilterText, getFilterValues, joinFilterValues, setFilterText } from "./filter-text";

describe("getFilterText", () => {
  it("reads the value of the filter as typed", () => {
    expect(getFilterText("notes modified:<7d", "modified")).toBe("<7d");
  });

  it("matches the key without case", () => {
    expect(getFilterText("Modified:today", "modified")).toBe("today");
  });

  it("ignores an excluded filter, an escaped key, and a missing one", () => {
    expect(getFilterText("-modified:today", "modified")).toBeNull();
    expect(getFilterText("modified\\:today", "modified")).toBeNull();
    expect(getFilterText("notes", "modified")).toBeNull();
  });
});

describe("getFilterValues", () => {
  it("splits every included filter of the key at commas, without quotes", () => {
    expect(getFilterValues('in:work,"my notes" x in:archive -in:old', "in")).toEqual(["work", "my notes", "archive"]);
  });
});

describe("setFilterText", () => {
  it("adds the filter after the rest of the query", () => {
    expect(setFilterText("meeting notes", "in", "work")).toBe("meeting notes in:work");
    expect(setFilterText("", "in", "work")).toBe("in:work");
    expect(setFilterText("notes  ", "in", "work")).toBe("notes in:work");
  });

  it("replaces the filter where it is, and drops a second one of the same key", () => {
    expect(setFilterText("in:work notes in:archive type:md", "in", "personal")).toBe("in:personal notes type:md");
  });

  it("removes the filter and the space after it", () => {
    expect(setFilterText("in:work notes", "in", null)).toBe("notes");
    expect(setFilterText("notes in:work type:md", "in", null)).toBe("notes type:md");
    expect(setFilterText("notes in:work", "in", null)).toBe("notes");
  });

  it("leaves an excluded filter and an escaped key alone", () => {
    expect(setFilterText("-in:archive in\\:x", "in", "work")).toBe("-in:archive in\\:x in:work");
    expect(setFilterText("-in:archive", "in", null)).toBe("-in:archive");
  });

  it("adds the filter before a phrase whose quote isn't closed yet, so it stays a filter", () => {
    expect(setFilterText('notes "weekly plan', "in", "work")).toBe('notes in:work "weekly plan');
  });

  it("writes the lowercase key whatever case it was typed in", () => {
    expect(setFilterText("IN:work", "in", "notes")).toBe("in:notes");
  });
});

describe("joinFilterValues", () => {
  it("joins with commas, quoting a value with a space, a comma, or a quote", () => {
    expect(joinFilterValues(["work", "My Notes", "a,b", 'say "hi"'])).toBe('work,"My Notes","a,b","say hi"');
  });

  it("reads back as the same values", () => {
    const values = ["work", "My Notes/drafts", "a,b"];
    expect(getFilterValues(`in:${joinFilterValues(values)}`, "in")).toEqual(values);
  });
});
