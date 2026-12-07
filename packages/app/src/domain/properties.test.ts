import { describe, expect, it } from "vitest";

import {
  addProperty,
  propertyKeyProblem,
  readProperties,
  removeProperty,
  renameProperty,
  setPropertyValue,
} from "./properties";

const BODY = "# Trip\n\n- [ ] pack\n";

describe("readProperties", () => {
  it("reads each field's value as written after its key", () => {
    const text = [
      "---",
      'title: "A title: with a colon"',
      "draft: true",
      "date: 2026-12-03",
      "tags: [draft, ideas]",
      "empty:",
      "---",
      "",
      BODY,
    ].join("\n");

    expect(readProperties(text)).toEqual([
      { key: "title", value: '"A title: with a colon"', isMultiline: false },
      { key: "draft", value: "true", isMultiline: false },
      { key: "date", value: "2026-12-03", isMultiline: false },
      { key: "tags", value: "[draft, ideas]", isMultiline: false },
      { key: "empty", value: "", isMultiline: false },
    ]);
  });

  it("reads a value written over several lines as its lines, as written", () => {
    const text = "---\ntags:\n  - a\n  # not this one\n  - b\n\n# about the next field\nnext: x\n---\nBody";

    expect(readProperties(text)).toEqual([
      { key: "tags", value: "  - a\n  # not this one\n  - b", isMultiline: true },
      { key: "next", value: "x", isMultiline: false },
    ]);
  });

  it("keeps a trailing comment as part of the value", () => {
    expect(readProperties("---\ntitle: Trip # working title\n---\n")).toEqual([
      { key: "title", value: "Trip # working title", isMultiline: false },
    ]);
  });

  it("reads CRLF line endings", () => {
    expect(readProperties("---\r\ntitle: Trip\r\ntags:\r\n- a\r\n- b\r\n---\r\n\r\nBody")).toEqual([
      { key: "title", value: "Trip", isMultiline: false },
      { key: "tags", value: "- a\n- b", isMultiline: true },
    ]);
  });

  it("reads an empty block as no fields", () => {
    expect(readProperties("---\n---\nBody")).toEqual([]);
  });

  it("is null without front matter, or for a block that isn't flat", () => {
    expect(readProperties("Just text")).toBeNull();
    expect(readProperties("---\nmap:\n  key: value\n---\n")).toBeNull();
    expect(readProperties("---\ntitle: a\ntitle: b\n---\n")).toBeNull();
  });
});

describe("setPropertyValue", () => {
  it("rewrites only the field's line, leaving every other byte as it was", () => {
    const block = "---\n# Kept as written\ntitle:   'Trip'  \ndraft: true # flip me\ntags: [a,  b]\n---\n\n\n";
    const text = block + BODY;

    expect(setPropertyValue(text, "draft", "false")).toBe(
      "---\n# Kept as written\ntitle:   'Trip'  \ndraft: false\ntags: [a,  b]\n---\n\n\n" + BODY,
    );
  });

  it("keeps the spacing between the key and its value", () => {
    expect(setPropertyValue("---\ntitle:\t  Trip\n---\n", "title", "Hike")).toBe("---\ntitle:\t  Hike\n---\n");
  });

  it("writes a value into an empty field with one space after the colon", () => {
    expect(setPropertyValue("---\ntitle:\n---\n", "title", '"Hike: day one"')).toBe(
      '---\ntitle: "Hike: day one"\n---\n',
    );
  });

  it("writes an empty value as the key alone", () => {
    expect(setPropertyValue("---\ntitle: Trip\nnext: x\n---\n", "title", "")).toBe("---\ntitle:\nnext: x\n---\n");
  });

  it("writes a value of several lines under its key, replacing the lines it had", () => {
    const text = "---\ntags:\n  - a\n  - b\n# about next\nnext: x\n---\n" + BODY;

    expect(setPropertyValue(text, "tags", "  - a\n  - c\n  - d")).toBe(
      "---\ntags:\n  - a\n  - c\n  - d\n# about next\nnext: x\n---\n" + BODY,
    );
  });

  it("keeps a field of several lines under its key when it is emptied", () => {
    expect(setPropertyValue("---\ntags:\n- a\nnext: x\n---\n", "tags", "")).toBe("---\ntags:\nnext: x\n---\n");
  });

  it("writes a line break typed into a field of one line under its key", () => {
    expect(setPropertyValue("---\ntags: a\n---\n", "tags", "- a\n- b")).toBe("---\ntags:\n- a\n- b\n---\n");
  });

  it("drops the line breaks and spaces at the end of a value", () => {
    expect(setPropertyValue("---\ntags:\n- a\n---\n", "tags", "- a\n- b\n\n")).toBe("---\ntags:\n- a\n- b\n---\n");
    expect(setPropertyValue("---\ntitle: a\n---\n", "title", "b  ")).toBe("---\ntitle: b\n---\n");
  });

  it("writes the note's CRLF line endings", () => {
    const text = "---\r\ntitle: Trip\r\ntags:\r\n- a\r\n---\r\n\r\nBody\r\n";

    expect(setPropertyValue(text, "tags", "- a\n- b")).toBe(
      "---\r\ntitle: Trip\r\ntags:\r\n- a\r\n- b\r\n---\r\n\r\nBody\r\n",
    );
    expect(setPropertyValue(text, "title", "Hike")).toBe("---\r\ntitle: Hike\r\ntags:\r\n- a\r\n---\r\n\r\nBody\r\n");
  });

  it("writes a value that makes the block unreadable as typed", () => {
    const changed = setPropertyValue("---\ntitle: Trip\n---\nBody", "title", "[unclosed");

    expect(changed).toBe("---\ntitle: [unclosed\n---\nBody");
    expect(readProperties(changed)).toBeNull();
  });

  it("leaves a note without the field unchanged", () => {
    const text = "---\ntitle: Trip\n---\nBody";

    expect(setPropertyValue(text, "missing", "x")).toBe(text);
    expect(setPropertyValue("Body", "title", "x")).toBe("Body");
  });

  it("works on a block that closes with ... and has no line break after it", () => {
    expect(setPropertyValue("---\ntitle: Trip\n...", "title", "Hike")).toBe("---\ntitle: Hike\n...");
  });
});

describe("renameProperty", () => {
  it("rewrites only the key on its own line", () => {
    const text = "---\ntitle:   Trip # note\ntags:\n  - a\n---\n\n" + BODY;

    expect(renameProperty(text, "title", "name")).toBe("---\nname:   Trip # note\ntags:\n  - a\n---\n\n" + BODY);
    expect(renameProperty(text, "tags", "labels")).toBe("---\ntitle:   Trip # note\nlabels:\n  - a\n---\n\n" + BODY);
  });

  it("trims the new key", () => {
    expect(renameProperty("---\ntitle: Trip\n---\n", "title", "  name ")).toBe("---\nname: Trip\n---\n");
  });

  it("renames a key with spaces in it", () => {
    expect(renameProperty("---\nmy title: Trip\n---\n", "my title", "your title")).toBe("---\nyour title: Trip\n---\n");
  });
});

describe("addProperty", () => {
  it("adds an empty field at the end of the block", () => {
    const text = "---\ntitle: Trip\n# last comment\n---\n\n" + BODY;

    expect(addProperty(text, " status ")).toBe("---\ntitle: Trip\n# last comment\nstatus:\n---\n\n" + BODY);
  });

  it("adds to an empty block, with the note's line endings", () => {
    expect(addProperty("---\r\n---\r\nBody", "title")).toBe("---\r\ntitle:\r\n---\r\nBody");
  });
});

describe("removeProperty", () => {
  it("removes the field's lines only", () => {
    const text = "---\ntitle: Trip\n# about tags\ntags:\n  - a\n  - b\n\nnext: x\n---\n\n" + BODY;

    expect(removeProperty(text, "tags")).toBe("---\ntitle: Trip\n# about tags\n\nnext: x\n---\n\n" + BODY);
    expect(removeProperty(text, "title")).toBe("---\n# about tags\ntags:\n  - a\n  - b\n\nnext: x\n---\n\n" + BODY);
  });

  it("removes the whole block, with the blank lines after it, with the last field", () => {
    expect(removeProperty("---\ntitle: Trip\n---\n\n\n" + BODY, "title")).toBe(BODY);
    expect(removeProperty("---\r\ntitle: Trip\r\n---\r\n\r\nBody", "title")).toBe("Body");
    expect(removeProperty("---\ntitle: Trip\n---", "title")).toBe("");
  });
});

describe("propertyKeyProblem", () => {
  const text = "---\ntitle: Trip\ntags: [a]\n---\n";

  it("accepts a new key, trimmed", () => {
    expect(propertyKeyProblem(text, "  status ")).toBeNull();
  });

  it("refuses an empty key, one with a colon, and one already in the block", () => {
    expect(propertyKeyProblem(text, "   ")).toBe("empty");
    expect(propertyKeyProblem(text, "a:b")).toBe("colon");
    expect(propertyKeyProblem(text, " tags ")).toBe("taken");
  });

  it("accepts a field's own key when renaming it", () => {
    expect(propertyKeyProblem(text, "tags", "tags")).toBeNull();
    expect(propertyKeyProblem(text, "title", "tags")).toBe("taken");
  });
});
