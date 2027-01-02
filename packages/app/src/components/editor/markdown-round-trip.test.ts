import { defaultValueCtx, Editor, parserCtx, rootCtx, serializerCtx } from "@milkdown/core";
import { describe, expect, it } from "vitest";

import { markdownSyntax } from "./markdown-blocks/syntax";

interface DocJson {
  type: string;
  attrs?: Record<string, unknown>;
  content?: DocJson[];
  text?: string;
}

/**
 * Round-trips Markdown through the same schema, parser, and serializer the WYSIWYG editor uses,
 * without mounting a visible editor view. This exercises the actual fidelity boundary users hit:
 * open an existing file, make no visual change, and confirm Save doesn't rewrite it unexpectedly.
 */
async function withEditor<T>(
  markdown: string,
  read: (parse: (text: string) => DocJson, serialize: (doc: DocJson) => string) => T,
): Promise<T> {
  const editor = Editor.make().config((ctx) => {
    ctx.set(rootCtx, document.createElement("div"));
    ctx.set(defaultValueCtx, markdown);
  });
  editor.use(markdownSyntax);
  await editor.create();

  try {
    return editor.action((ctx) => {
      const parser = ctx.get(parserCtx);
      const serializer = ctx.get(serializerCtx);
      const docs = new Map<DocJson, Parameters<typeof serializer>[0]>();
      return read(
        (text) => {
          const doc = parser(text);
          if (!doc) {
            throw new Error("Parser returned no document");
          }
          const json = doc.toJSON() as DocJson;
          docs.set(json, doc);
          return json;
        },
        (json) => serializer(docs.get(json)!),
      );
    });
  } finally {
    await editor.destroy();
  }
}

function roundTrip(markdown: string): Promise<string> {
  return withEditor(markdown, (parse, serialize) => serialize(parse(markdown)));
}

/** The document the editor reads from `markdown`, as JSON. */
function parse(markdown: string): Promise<DocJson> {
  return withEditor(markdown, (read) => read(markdown));
}

/** Every node of `doc` of the given type, in document order. */
function nodesOf(doc: DocJson, type: string): DocJson[] {
  const found = doc.type === type ? [doc] : [];
  return [...found, ...(doc.content ?? []).flatMap((child) => nodesOf(child, type))];
}

describe("Markdown round-trip fidelity", () => {
  it("preserves headings", async () => {
    const result = await roundTrip("# Title\n\n## Subtitle\n");
    expect(result.trim()).toBe("# Title\n\n## Subtitle");
  });

  it.each(["-", "*", "+"])("preserves nested list structure, item text, and the %s bullet marker", async (marker) => {
    const source = `${marker} one\n  ${marker} nested one\n  ${marker} nested two\n${marker} two\n`;
    expect(await roundTrip(source)).toBe(source);
  });

  it("preserves links", async () => {
    const result = await roundTrip("See [Vista](https://example.com/vista) for more.\n");
    expect(result.trim()).toBe("See [Vista](https://example.com/vista) for more.");
  });

  describe("wiki links", () => {
    it.each([
      ["a name", "See [[Plan]] now.\n"],
      ["a shown text and a heading", "[[Plan|the plan]] and [[work/Plan#Goals]]\n"],
      ["an embed", "![[Plan]]\n"],
      ["a list item", "- [[Plan]]\n"],
      ["a heading", "# [[Plan]]\n"],
      ["a quote", "> [[Plan]]\n"],
      ["a table cell, with its pipe escaped", "| [[Plan\\|the plan]] |\n| ------------------ |\n"],
      ["two side by side", "[[One]][[Two]]\n"],
      ["a name with underscores", "[[my_plan_v2]] and [[_draft]]\n"],
      ["a name with other punctuation", "[[R&D ~ 2026 (v1.2), it's #1]]\n"],
      ["an accented name", "[[Reunião de março]]\n"],
      ["a file's name", "[[new.md]] and [[v1.2/raw.csv]]\n"],
      ["bold text around it", "**[[Plan]]** and *[[Other]]*\n"],
      ["a price before it", "Costs $5, see [[Plan]].\n"],
    ])("leaves %s as it was written", async (_form, source) => {
      expect(await roundTrip(source)).toBe(source);
    });

    // Every ASCII punctuation mark, where it could open, close, or sit inside a mark, and twice, so two could pair.
    it("reads the same after writing, whatever punctuation its name holds", async () => {
      const marks = Array.from({ length: 95 }, (_, at) => String.fromCharCode(32 + at)).filter(
        (char) => !/[\w\s]/.test(char) || char === "_",
      );
      const forms = marks.flatMap((mark) => {
        const escaped = `\\${mark}`;
        return [
          `\\[\\[${escaped}a]] \\[\\[b${escaped}]]`,
          `\\[\\[a${escaped}b]] \\[\\[c${escaped}d]]`,
          `\\[\\[a ${escaped} b]] \\[\\[c ${escaped} d]]`,
          `\\[\\[${escaped}-a]] \\[\\[b-${escaped}-]]`,
          `_x \\[\\[${escaped}a]]_`,
          `*x \\[\\[${escaped}a]]*`,
          `~~x \\[\\[${escaped}a]]~~`,
          `\\[\\[Plan]]${escaped}a)`,
        ];
      });
      const source = `${forms.join("\n\n")}\n`;

      await withEditor(source, (read, write) => {
        const before = read(source);
        expect(read(write(before))).toEqual(before);
      });
    });

    it.each([
      ["a link", "\\[\\[Plan]]\\(there)\n"],
      ["an entity", "\\[\\[a \\&amp; b]]\n"],
      ["math", "\\[\\[\\$a\\$]]\n"],
      ["a footnote", "\\[\\[^1]]\n\n[^1]: Note.\n"],
    ])("keeps the escape that stops it from reading as %s", async (_form, source) => {
      expect(await parse(await roundTrip(source))).toEqual(await parse(source));
    });

    it.each(["an \\[open] bracket\n", "\\[\\[never closed\n", "\\[\\[]]\n"])(
      "still escapes the brackets of %j, which is no wiki link",
      async (source) => {
        expect(await roundTrip(source)).toBe(source);
      },
    );
  });

  it("preserves fenced code blocks including the language tag", async () => {
    const source = "```ts\nconst x = 1;\n```\n";
    const result = await roundTrip(source);
    expect(result.trim()).toBe("```ts\nconst x = 1;\n```");
  });

  it("preserves blockquotes", async () => {
    const result = await roundTrip("> A quoted line.\n> A second line.\n");
    expect(result).toContain("> A quoted line.");
    expect(result).toContain("A second line.");
  });

  it("preserves GFM tables", async () => {
    const source = "| A | B |\n| --- | --- |\n| 1 | 2 |\n";
    const result = await roundTrip(source);
    expect(result).toContain("| A");
    expect(result).toContain("| B");
    expect(result).toContain("| 1");
    expect(result).toContain("| 2");
  });

  it("preserves each column's alignment in the delimiter row", async () => {
    const source = "| Left | Center | Right | None |\n| :--- | :----: | ----: | ---- |\n| a | b | c | d |\n";

    const result = await roundTrip(source);

    expect(result.split("\n")[1]).toMatch(/^\| :-+ \| :-+: \| -+: \| -+ \|$/);
    expect(await roundTrip(result)).toBe(result);
  });

  it("reads each column's alignment into every cell of the column", async () => {
    const doc = await parse("| A | B |\n| :-: | --: |\n| 1 | 2 |\n");

    const alignments = [...nodesOf(doc, "table_header"), ...nodesOf(doc, "table_cell")].map(
      (cell) => cell.attrs?.alignment,
    );
    expect(alignments).toEqual(["center", "right", "center", "right"]);
  });

  it("preserves GFM task list checked state", async () => {
    const source = "- [ ] todo\n- [x] done\n";
    const result = await roundTrip(source);
    expect(result).toContain("[ ] todo");
    expect(result).toContain("[x] done");
  });

  it("preserves emphasis and strong marker style", async () => {
    const asterisks = await roundTrip("This is *emphasis* and **strong** text.\n");
    expect(asterisks.trim()).toBe("This is *emphasis* and **strong** text.");

    const underscores = await roundTrip("This is _emphasis_ and __strong__ text.\n");
    expect(underscores.trim()).toBe("This is _emphasis_ and __strong__ text.");
  });

  describe("dividers", () => {
    it.each(["Above\n\n---\n\nBelow\n", "> ---\n"])("writes %j with dashes", async (source) => {
      expect(await roundTrip(source)).toBe(source);
    });

    // Dashes right under the text above would read as the underline of a heading.
    it.each(["- one\n  ***\n", "> [!NOTE]\n> ***\n", "- ***\n"])("writes %j with stars", async (source) => {
      expect(await roundTrip(source)).toBe(source);
    });
  });

  describe("callouts", () => {
    it.each(["NOTE", "TIP", "IMPORTANT", "WARNING", "CAUTION"])("reads and writes back a %s alert", async (type) => {
      const source = `> [!${type}]\n> Body text.\n`;
      expect(await roundTrip(source)).toBe(source);
      const [callout] = nodesOf(await parse(source), "callout");
      expect(callout?.attrs?.marker).toBe(type);
    });

    it.each([
      ["a marker in lower case", "> [!note]\n> Body text.\n"],
      ["a marker in mixed case", "> [!Warning]\n> Body text.\n"],
      ["a marker on its own paragraph", "> [!TIP]\n>\n> Body text.\n"],
      ["a marker with no body", "> [!CAUTION]\n"],
      ["a body of several blocks", "> [!NOTE]\n> One.\n>\n> - two\n> - three\n"],
      ["a callout inside a list", "- item\n\n  > [!NOTE]\n  > Body text.\n"],
    ])("keeps %s as written", async (_case, source) => {
      expect(await roundTrip(source)).toBe(source);
      expect(nodesOf(await parse(source), "callout")).toHaveLength(1);
    });

    it.each([
      ["another type", "> [!INFO]\n> Body text.\n"],
      ["text after the marker", "> [!note] Title\n> Body text.\n"],
      ["a marker after the first line", "> Text.\n> [!NOTE]\n"],
      ["a marker outside a quote", "[!NOTE]\nBody text.\n"],
    ])("keeps a quote with %s a quote, written back as it was", async (_case, source) => {
      expect(await roundTrip(source)).toBe(source);
      expect(nodesOf(await parse(source), "callout")).toHaveLength(0);
    });
  });

  describe("toggles", () => {
    const TOGGLE = "<details>\n<summary>Title</summary>\n\nBody in Markdown.\n\n</details>\n";

    it("reads and writes back a toggle", async () => {
      expect(await roundTrip(TOGGLE)).toBe(TOGGLE);
      const [toggle] = nodesOf(await parse(TOGGLE), "details");
      expect(toggle?.attrs?.open).toBe(false);
      expect(nodesOf(toggle!, "details_summary")[0]?.content?.[0]?.text).toBe("Title");
    });

    it("keeps the open attribute as written", async () => {
      const source = TOGGLE.replace("<details>", "<details open>");
      expect(await roundTrip(source)).toBe(source);
      expect(nodesOf(await parse(source), "details")[0]?.attrs?.open).toBe(true);
    });

    it.each([
      ["a body of several blocks", "<details>\n<summary>Title</summary>\n\n## Part\n\n- one\n- two\n\n</details>\n"],
      [
        "a toggle inside another",
        "<details>\n<summary>Outer</summary>\n\n<details>\n<summary>Inner</summary>\n\nBody.\n\n</details>\n\n</details>\n",
      ],
      ["Markdown in the summary, as text", "<details>\n<summary>**Not bold**</summary>\n\nBody.\n\n</details>\n"],
      ["text around it", "Before.\n\n<details>\n<summary>Title</summary>\n\nBody.\n\n</details>\n\nAfter.\n"],
    ])("keeps %s as written", async (_case, source) => {
      expect(await roundTrip(source)).toBe(source);
      expect(nodesOf(await parse(source), "details").length).toBeGreaterThan(0);
    });

    it("reads Markdown in the summary as plain text", async () => {
      const source = "<details>\n<summary>**Not bold**</summary>\n\nBody.\n\n</details>\n";
      const [summary] = nodesOf(await parse(source), "details_summary");
      expect(summary?.content).toEqual([{ type: "text", text: "**Not bold**" }]);
    });

    it.each([
      ["another attribute", '<details class="note">\n<summary>Title</summary>\n\nBody.\n\n</details>\n'],
      ["no blank line before the body", "<details>\n<summary>Title</summary>\nBody.\n</details>\n"],
      ["no summary", "<details>\n\nBody.\n\n</details>\n"],
      ["HTML in the summary", "<details>\n<summary><b>Title</b></summary>\n\nBody.\n\n</details>\n"],
      ["no closing tag", "<details>\n<summary>Title</summary>\n\nBody.\n"],
    ])("keeps a toggle with %s as HTML, written back as it was", async (_case, source) => {
      expect(await roundTrip(source)).toBe(source);
      expect(nodesOf(await parse(source), "details")).toHaveLength(0);
    });

    // Written back with a blank line before `</details>`, as every HTML block after a paragraph is today.
    it("keeps a toggle with no blank line after the body as HTML", async () => {
      const source = "<details>\n<summary>Title</summary>\n\nBody.\n</details>\n";
      expect(nodesOf(await parse(source), "details")).toHaveLength(0);
    });
  });

  describe("math", () => {
    it.each([
      ["inline math", "Euler: $e^{i\\pi} + 1 = 0$.\n", "e^{i\\pi} + 1 = 0"],
      ["inline math at the start of a line", "$x^2$ grows.\n", "x^2"],
      ["inline math holding an escaped dollar", "Cost: $\\$5 + x$.\n", "\\$5 + x"],
    ])("reads and writes back %s", async (_case, source, tex) => {
      expect(await roundTrip(source)).toBe(source);
      expect(nodesOf(await parse(source), "math_inline")[0]?.attrs?.value).toBe(tex);
    });

    it("reads and writes back a math block", async () => {
      const source = "$$\n\\sum_{i=1}^n i = \\frac{n(n+1)}{2}\n$$\n";
      expect(await roundTrip(source)).toBe(source);
      expect(nodesOf(await parse(source), "math_block")[0]?.attrs?.value).toBe("\\sum_{i=1}^n i = \\frac{n(n+1)}{2}");
    });

    it.each([
      ["prices", "Prices: $5 and $10.\n"],
      ["a space after the opening dollar", "Pay $ 5 and $6 now.\n"],
      ["a space before the closing dollar", "From $x to y $ there.\n"],
      ["a digit after the closing dollar", "Between $a$5 and more.\n"],
      ["a lone dollar", "It costs 5$.\n"],
      ["two dollars inside a line", "Write $$x$$ for display.\n"],
      ["two dollars with text after them at the start of a line", "$$ is a sign.\n"],
      ["a dollar sign in inline code", "Use `$x$` literally.\n"],
      ["math that spans lines", "From $x\nto y$ there.\n"],
      ["a math block that is never closed", "$$\nx^2\n"],
    ])("keeps %s as text, written back as it was", async (_case, source) => {
      expect(await roundTrip(source)).toBe(source);
      const doc = await parse(source);
      expect([...nodesOf(doc, "math_inline"), ...nodesOf(doc, "math_block")]).toHaveLength(0);
    });

    it("keeps escaped dollars escaped where they would otherwise read as math", async () => {
      const source = "Not math: \\$x\\$.\n";
      expect(await roundTrip(source)).toBe(source);
      expect(nodesOf(await parse(source), "math_inline")).toHaveLength(0);
    });
  });

  describe("footnotes", () => {
    it.each([
      ["a numbered footnote", "Text[^1].\n\n[^1]: The note.\n"],
      ["a named footnote", "Text[^source].\n\n[^source]: The note.\n"],
      ["several footnotes", "One[^a] and two[^b].\n\n[^a]: First.\n\n[^b]: Second.\n"],
    ])("reads and writes back %s", async (_case, source) => {
      expect(await roundTrip(source)).toBe(source);
      expect(nodesOf(await parse(source), "footnote_reference").length).toBeGreaterThan(0);
    });

    it.each(["[^](x)", "[^][x]", "[^]: x"])("keeps %j text, where it could read as a link", async (text) => {
      const source = `\\${text}\n\n[x]: /x\n`;
      expect(await parse(await roundTrip(source))).toEqual(await parse(source));
    });

    it("keeps a caret that only looks like a footnote as text", async () => {
      const source = "A power x^1 here.\n";
      expect(await roundTrip(source)).toBe(source);
      expect(nodesOf(await parse(source), "footnote_reference")).toHaveLength(0);
    });
  });

  describe("code blocks", () => {
    it.each([
      ["a tag Vista has no grammar for", "```made-up-language\nsome code\n```\n"],
      ["no tag", "```\nplain\n```\n"],
      ["a tag in another case", "```TypeScript\nconst x = 1;\n```\n"],
    ])("keeps %s as written", async (_case, source) => {
      expect(await roundTrip(source)).toBe(source);
    });
  });
});
