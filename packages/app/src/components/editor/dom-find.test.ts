import { afterEach, describe, expect, it } from "vitest";

import { createDomFindTarget, type DomEdit, type DomMatch, type RenderedTextEditor } from "./dom-find";

const query = (text: string) => ({ text, caseSensitive: false, wholeWord: false, regexp: false });

function mount(html: string) {
  const root = document.createElement("div");
  root.innerHTML = html;
  document.body.append(root);
  return { root, target: createDomFindTarget(() => root) };
}

/**
 * An editor that changes the DOM itself, as the Markdown editor's view does once its change is
 * made. Text inside `data-readonly` can't be replaced, as a note's properties can't.
 */
function createEditor(): RenderedTextEditor & { calls: DomEdit[][] } {
  const calls: DomEdit[][] = [];
  const nodeOf = (match: DomMatch) => ("range" in match ? match.range.startContainer : match.field);
  return {
    calls,
    canReplace: (match) => nodeOf(match).parentElement?.closest("[data-readonly]") === null,
    replace: (edits) => {
      calls.push([...edits]);
      for (const { match, text } of edits) {
        if ("field" in match) {
          match.field.value = text;
        }
      }
      // Ranges are live, so every offset is read before any text changes, as the Markdown editor
      // reads its positions; then the last goes first, so earlier offsets in the same text hold.
      const spans = edits.flatMap(({ match, text }) =>
        "range" in match
          ? [
              {
                node: match.range.startContainer as Text,
                from: match.range.startOffset,
                to: match.range.endOffset,
                text,
              },
            ]
          : [],
      );
      spans.sort((a, b) => b.from - a.from);
      for (const { node, from, to, text } of spans) {
        node.data = node.data.slice(0, from) + text + node.data.slice(to);
      }
    },
  };
}

function mountEditable(html: string) {
  const root = document.createElement("div");
  root.innerHTML = html;
  document.body.append(root);
  const editor = createEditor();
  return {
    root,
    editor,
    target: createDomFindTarget(
      () => root,
      () => editor,
    ),
  };
}

afterEach(() => {
  document.body.replaceChildren();
});

describe("createDomFindTarget", () => {
  it("counts matches in text and in field values", () => {
    const { target } = mount('<p>Bob and bob</p><input value="BOB" /><input value="Alice" />');

    expect(target.search(query("bob"))).toEqual({ total: 3, current: 1, invalid: false });
  });

  it("marks the current field match and moves it with next and previous, wrapping", () => {
    const { root, target } = mount('<input value="one" /><input value="two" /><input value="one" />');
    const [first, second, third] = root.querySelectorAll("input");

    target.search(query("one"));
    expect(first).toHaveAttribute("data-find-match", "current");
    expect(second).not.toHaveAttribute("data-find-match");
    expect(third).toHaveAttribute("data-find-match", "");

    expect(target.findNext()).toMatchObject({ current: 2 });
    expect(third).toHaveAttribute("data-find-match", "current");
    expect(target.findNext()).toMatchObject({ current: 1 });
    expect(target.findPrevious()).toMatchObject({ current: 2 });
  });

  it("keeps the current match when the same query runs again", () => {
    const { target } = mount("<p>a a a</p>");
    target.search(query("a"));
    target.findNext();

    expect(target.refresh()).toMatchObject({ total: 3, current: 2 });
  });

  it("skips buttons and regions marked as not file text", () => {
    const { target } = mount('<button>Add Row</button><p data-find-skip>Row</p><input value="Row" />');

    expect(target.search(query("row"))).toMatchObject({ total: 1 });
  });

  it("does not replace without an editor", () => {
    const { target } = mount("<p>text</p>");
    target.search(query("text"));

    expect(target.canReplace).toBe(false);
    expect(target.replaceAll("other")).toMatchObject({ total: 1 });
  });

  describe("with an editor", () => {
    it("replaces the current match and moves to the next one", () => {
      const { root, target } = mountEditable("<p>one two one</p><p>one</p>");
      target.search(query("one"));
      target.findNext();

      expect(target.replace("1")).toEqual({ total: 2, current: 2, invalid: false });
      expect(root.textContent).toBe("one two 1one");
    });

    it("moves past a replacement that matches again, rather than replacing it twice", () => {
      const { root, target } = mountEditable("<p>a b a</p>");
      target.search(query("a"));

      expect(target.replace("aa")).toMatchObject({ total: 3, current: 3 });
      target.replace("aa");
      expect(root.textContent).toBe("aa b aa");
    });

    it("expands groups in a regular expression's replacement", () => {
      const { root, target } = mountEditable("<p>2026-12-02</p>");
      target.search({ ...query(String.raw`(\d+)-(\d+)-(\d+)`), regexp: true });

      target.replace("$3/$2/$1");

      expect(root.textContent).toBe("02/12/2026");
    });

    it("passes over a match the editor can't change", () => {
      const { root, editor, target } = mountEditable("<p data-readonly>tag</p><p>tag</p>");
      target.search(query("tag"));

      expect(target.replace("label")).toMatchObject({ current: 2 });
      expect(editor.calls).toHaveLength(0);
      target.replace("label");
      expect(root.textContent).toBe("taglabel");
    });

    it("replaces every match it can as one change, leaving none selected", () => {
      const { root, editor, target } = mountEditable(
        '<p data-readonly>x</p><p>x and x</p><input value="x, x" /><input value="y" />',
      );
      target.search(query("x"));

      expect(target.replaceAll("z")).toEqual({ total: 1, current: null, invalid: false });
      expect(editor.calls).toHaveLength(1);
      expect(root.textContent).toBe("xz and z");
      expect(root.querySelector("input")).toHaveValue("z, z");
    });

    it("replaces every match in the current field, which is one match", () => {
      const { root, target } = mountEditable('<input value="ab ab" /><input value="ab" />');
      target.search(query("ab"));

      expect(target.replace("c")).toMatchObject({ total: 1, current: 1 });
      expect(root.querySelector("input")).toHaveValue("c c");
    });
  });

  it("reports an invalid regular expression", () => {
    const { target } = mount("<p>text</p>");

    expect(target.search({ ...query("("), regexp: true })).toMatchObject({ total: 0, invalid: true });
  });

  it("removes its marks when cleared", () => {
    const { root, target } = mount('<input value="x" />');
    target.search(query("x"));

    target.clear();

    expect(root.querySelector("[data-find-match]")).toBeNull();
  });

  it("returns focus to the editable text before a field above it, such as a note's properties", () => {
    const { root, target } = mount('<input value="title" /><div contenteditable="true">Text</div>');

    target.focus();

    expect(document.activeElement).toBe(root.querySelector("[contenteditable]"));
  });

  it("returns focus to the first field when there is no editable text", () => {
    const { root, target } = mount('<input value="a" /><input value="b" />');

    target.focus();

    expect(document.activeElement).toBe(root.querySelector("input"));
  });
});
