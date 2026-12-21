import { afterEach, describe, expect, it } from "vitest";

import {
  blockAt,
  blockKind,
  deleteBlock,
  duplicateBlock,
  insertBlock,
  moveBlock,
  moveBlockTo,
  turnInto,
} from "./blocks";
import { createTestEditor, type TestEditor } from "./test-editor";

let editor: TestEditor | null = null;

async function open(markdown: string): Promise<TestEditor> {
  editor = await createTestEditor(markdown);
  return editor;
}

afterEach(async () => {
  await editor?.destroy();
  editor = null;
});

describe("blockAt", () => {
  it("finds the list item, with its nested items, as the block a cursor in it is in", async () => {
    const { view, placeCursor } = await open("- a\n- b\n  - b1\n");
    placeCursor("b1");

    const block = blockAt(view.state, view.state.selection.from)!;

    expect(block.node.type.name).toBe("list_item");
    expect(block.node.textContent).toBe("b1");
  });

  it("finds a whole quote, not the paragraph inside it", async () => {
    const { view, placeCursor } = await open("> quoted\n");
    placeCursor("quoted");

    expect(blockAt(view.state, view.state.selection.from)?.node.type.name).toBe("blockquote");
  });

  it("finds no block in a footnote's definition", async () => {
    const { view, placeCursor } = await open("Text[^1]\n\n[^1]: The note.\n");
    placeCursor("The note");

    expect(blockAt(view.state, view.state.selection.from)).toBeNull();
  });
});

describe("blockKind", () => {
  it("names what a block is as Turn Into lists it", async () => {
    const { view } = await open(
      "Text\n\n## Heading\n\n- item\n\n1. first\n\n- [ ] task\n\n> quote\n\n```\ncode\n```\n\n#### Small\n",
    );
    const kinds: (string | null)[] = [];
    view.state.doc.forEach((node, offset) => {
      const at = node.type.name.endsWith("_list") ? offset + 1 : offset;
      kinds.push(blockKind(view.state, at));
    });

    expect(kinds).toEqual(["text", "heading2", "bulletList", "orderedList", "taskList", "quote", "codeBlock", null]);
  });
});

describe("moving a block", () => {
  it("doesn't move a block past a footnote's definition", async () => {
    const { markdown, placeCursor, run } = await open("Text[^1]\n\nLast\n\n[^1]: The note.\n");
    placeCursor("Last");

    expect(run(moveBlock(1))).toBe(false);
    expect(markdown()).toBe("Text[^1]\n\nLast\n\n[^1]: The note.\n");
  });

  it("swaps the block the cursor is in with the next one", async () => {
    const { placeCursor, run, markdown } = await open("A\n\nB\n\nC\n");
    placeCursor("A");

    expect(run(moveBlock(1))).toBe(true);

    expect(markdown()).toBe("B\n\nA\n\nC\n");
  });

  it("moves a list item with its nested items among its siblings", async () => {
    const { placeCursor, run, markdown } = await open("- a\n- b\n  - b1\n- c\n");
    placeCursor("b");

    run(moveBlock(-1));

    expect(markdown()).toBe("- b\n  - b1\n- a\n- c\n");
  });

  it("keeps the cursor where it was in the moved block", async () => {
    const { view, placeCursor, run } = await open("First\n\nSecond\n");
    placeCursor("Second", 3);

    run(moveBlock(-1));

    expect(view.state.selection.$from.parent.textContent).toBe("Second");
    expect(view.state.selection.$from.parentOffset).toBe(3);
  });

  it("does nothing past the first or last place", async () => {
    const { placeCursor, run, markdown } = await open("A\n\nB\n");
    placeCursor("A");

    expect(run(moveBlock(-1))).toBe(false);
    placeCursor("B");
    expect(run(moveBlock(1))).toBe(false);
    expect(markdown()).toBe("A\n\nB\n");
  });

  it("moves a block to a place among its siblings", async () => {
    const { view, run, markdown } = await open("A\n\nB\n\nC\n\nD\n");

    run(moveBlockTo(0, 2));
    expect(markdown()).toBe("B\n\nC\n\nA\n\nD\n");

    const lastPosition = view.state.doc.content.size - view.state.doc.lastChild!.nodeSize;
    run(moveBlockTo(lastPosition, 0));
    expect(markdown()).toBe("D\n\nB\n\nC\n\nA\n");
  });
});

describe("duplicating and deleting a block", () => {
  it("puts a copy of the block after it", async () => {
    const { placeCursor, run, markdown } = await open("## Plan\n\nText\n");
    placeCursor("Plan");

    run(duplicateBlock());

    expect(markdown()).toBe("## Plan\n\n## Plan\n\nText\n");
  });

  it("deletes the block the cursor is in", async () => {
    const { placeCursor, run, markdown } = await open("A\n\nB\n\nC\n");
    placeCursor("B");

    run(deleteBlock());

    expect(markdown()).toBe("A\n\nC\n");
  });

  it("deletes a list whose only item is deleted", async () => {
    const { placeCursor, run, markdown } = await open("Intro\n\n- only\n");
    placeCursor("only");

    run(deleteBlock());

    expect(markdown()).toBe("Intro\n");
  });

  it("leaves an empty line when the note's only block is deleted", async () => {
    const { view, placeCursor, run, markdown } = await open("Alone\n");
    placeCursor("Alone");

    run(deleteBlock());

    expect(markdown()).toBe("");
    expect(view.state.doc.childCount).toBe(1);
  });
});

describe("inserting a block", () => {
  it("turns an empty line into the block chosen, with the cursor in it", async () => {
    const { view, run, markdown } = await open("Intro\n\nEnd\n");
    const emptyLine = view.state.doc.child(0).nodeSize;
    view.dispatch(view.state.tr.insert(emptyLine, view.state.schema.nodes.paragraph!.create()));

    run(insertBlock("heading2", emptyLine));
    view.dispatch(view.state.tr.insertText("Plan"));

    expect(markdown()).toBe("Intro\n\n## Plan\n\nEnd\n");
  });

  it("adds the block after a line with text", async () => {
    const { view, placeCursor, run, markdown } = await open("Intro\n\nEnd\n");
    placeCursor("Intro");

    run(insertBlock("codeBlock"));
    view.dispatch(view.state.tr.insertText("let a = 1;"));

    expect(markdown()).toBe("Intro\n\n```\nlet a = 1;\n```\n\nEnd\n");
  });

  it("adds a table of three columns, a header, and two rows", async () => {
    const { placeCursor, run, markdown } = await open("Intro\n");
    placeCursor("Intro");

    run(insertBlock("table"));

    expect(markdown()).toMatch(/^Intro\n\n\| +\| +\| +\|\n\| [-:]+ \| [-:]+ \| [-:]+ \|\n(\| +\| +\| +\|\n){2}$/);
  });

  it.each([
    ["callout", "> [!NOTE]\n> Body\n"],
    ["quote", "> Body\n"],
    ["bulletList", "- Body\n"],
    ["orderedList", "1. Body\n"],
    ["taskList", "- [ ] Body\n"],
  ] as const)("adds a %s that takes the text typed next", async (kind, expected) => {
    const { view, run, markdown } = await open("\n");

    run(insertBlock(kind, 0));
    view.dispatch(view.state.tr.insertText("Body"));

    expect(markdown()).toBe(expected);
  });

  it("adds a toggle with the cursor in its summary", async () => {
    const { view, run, markdown } = await open("\n");

    run(insertBlock("toggle", 0));
    view.dispatch(view.state.tr.insertText("Title"));

    expect(markdown()).toBe("<details>\n<summary>Title</summary>\n\n</details>\n");
  });

  it("adds a divider with a line after it to keep typing on", async () => {
    const { view, run, markdown } = await open("Intro\n");

    run(insertBlock("divider", 0));
    view.dispatch(view.state.tr.insertText("Next"));

    // The divider is written as every divider is, which is the serializer's choice and not this command's.
    expect(markdown()).toMatch(/^Intro\n\n(---|\*\*\*)\n\nNext\n$/);
  });

  it("adds an empty math block, selected", async () => {
    const { view, run } = await open("\n");

    run(insertBlock("mathBlock", 0));

    expect(view.state.doc.firstChild?.type.name).toBe("math_block");
    expect(view.state.selection.from).toBe(0);
  });
});

describe("turning a block into another", () => {
  it("turns a paragraph into a heading and back", async () => {
    const { placeCursor, run, markdown } = await open("Title\n");
    placeCursor("Title");

    run(turnInto("heading1"));
    expect(markdown()).toBe("# Title\n");

    run(turnInto("text"));
    expect(markdown()).toBe("Title\n");
  });

  it("turns a list item into text by taking it out of the list", async () => {
    const { placeCursor, run, markdown } = await open("- a\n- b\n");
    placeCursor("b");

    run(turnInto("text"));

    expect(markdown()).toBe("- a\n\nb\n");
  });

  it("turns a bulleted list into a numbered one", async () => {
    const { placeCursor, run, markdown } = await open("- a\n- b\n");
    placeCursor("b");

    run(turnInto("orderedList"));

    expect(markdown()).toBe("1. a\n2. b\n");
  });

  it("turns a list item into a task", async () => {
    const { placeCursor, run, markdown } = await open("- a\n- b\n");
    placeCursor("b");

    run(turnInto("taskList"));

    expect(markdown()).toBe("- a\n- [ ] b\n");
  });

  it("turns a list item into a heading below the list", async () => {
    const { placeCursor, run, markdown } = await open("- a\n- b\n");
    placeCursor("b");

    run(turnInto("heading2"));

    expect(markdown()).toBe("- a\n\n## b\n");
  });

  it("turns a quote into text", async () => {
    const { placeCursor, run, markdown } = await open("> said\n");
    placeCursor("said");

    run(turnInto("text"));

    expect(markdown()).toBe("said\n");
  });

  it("turns text into a quote", async () => {
    const { placeCursor, run, markdown } = await open("said\n");
    placeCursor("said");

    run(turnInto("quote"));

    expect(markdown()).toBe("> said\n");
  });

  it("can't turn a table into text", async () => {
    const { view, run } = await open("| a |\n| - |\n| b |\n");

    expect(run(turnInto("text", 0))).toBe(false);
    expect(view.state.doc.firstChild?.type.name).toBe("table");
  });
});
