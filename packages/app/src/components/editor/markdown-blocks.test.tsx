import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { MarkdownEditor } from "./markdown-editor";

async function renderEditor(content: string, copyText?: (text: string) => Promise<boolean>) {
  const onChange = vi.fn();
  const onReady = vi.fn();
  const { container } = render(
    <MarkdownEditor content={content} onChange={onChange} onReady={onReady} copyText={copyText} />,
  );
  await waitFor(() => expect(onReady).toHaveBeenCalled());
  return { container, onChange, editor: container.querySelector<HTMLElement>(".ProseMirror")! };
}

describe("MarkdownEditor callouts", () => {
  it("shows a callout as a box with its type, and not its marker as text", async () => {
    const { container, editor } = await renderEditor("> [!WARNING]\n> Mind the gap.\n");

    const callout = container.querySelector<HTMLElement>(".markdown-callout")!;
    expect(callout.dataset.callout).toBe("warning");
    expect(within(callout).getByRole("button", { name: "Warning" })).toBeInTheDocument();
    expect(callout).toHaveTextContent("Mind the gap.");
    expect(editor).not.toHaveTextContent("[!WARNING]");
  });

  it("rewrites only the marker, in upper case, from the type menu", async () => {
    const user = userEvent.setup();
    const { onChange } = await renderEditor("> [!note]\n> Body text.\n");

    await user.click(screen.getByRole("button", { name: "Note" }));
    const menu = screen.getByRole("menu", { name: "Callout Type" });
    const items = within(menu).getAllByRole("menuitemradio");
    expect(items.map((item) => item.textContent)).toEqual(["Note", "Tip", "Important", "Warning", "Caution"]);
    expect(within(menu).getByRole("menuitemradio", { name: "Note" })).toHaveAttribute("aria-checked", "true");

    await user.click(within(menu).getByRole("menuitemradio", { name: "Caution" }));

    await waitFor(() => expect(onChange.mock.lastCall?.[0]).toBe("> [!CAUTION]\n> Body text.\n"));
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("moves through the type menu with the arrow keys and closes it on Escape", async () => {
    const user = userEvent.setup();
    const { onChange } = await renderEditor("> [!TIP]\n> Body text.\n");
    const button = screen.getByRole("button", { name: "Tip" });

    await user.click(button);
    expect(screen.getByRole("menuitemradio", { name: "Tip" })).toHaveFocus();
    await user.keyboard("{ArrowDown}");
    expect(screen.getByRole("menuitemradio", { name: "Important" })).toHaveFocus();
    await user.keyboard("{Escape}");

    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(button).toHaveFocus();
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe("MarkdownEditor toggles", () => {
  const TOGGLE = "<details>\n<summary>Title</summary>\n\nBody text.\n\n</details>\n";

  it("starts hidden, and shows its body in the view only", async () => {
    const user = userEvent.setup();
    const { container, onChange } = await renderEditor(TOGGLE);
    const toggle = container.querySelector<HTMLElement>(".markdown-toggle")!;

    expect(toggle.querySelector(".markdown-toggle-summary")).toHaveTextContent("Title");
    const button = within(toggle).getByRole("button", { name: "Show Content" });
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(toggle).not.toHaveAttribute("data-shown");

    await user.click(button);

    expect(within(toggle).getByRole("button", { name: "Hide Content" })).toHaveAttribute("aria-expanded", "true");
    expect(toggle).toHaveAttribute("data-shown");
    expect(onChange).not.toHaveBeenCalled();
  });

  it("starts shown when written open", async () => {
    const { container } = await renderEditor(TOGGLE.replace("<details>", "<details open>"));

    expect(container.querySelector(".markdown-toggle")).toHaveAttribute("data-shown");
    expect(screen.getByRole("button", { name: "Hide Content" })).toHaveAttribute("aria-expanded", "true");
  });
});

describe("MarkdownEditor math", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders inline and block math with KaTeX", async () => {
    const { container } = await renderEditor("Euler: $e^{i\\pi}$.\n\n$$\nx^2\n$$\n");

    await waitFor(() => expect(container.querySelectorAll(".markdown-math .katex")).toHaveLength(2));
    expect(container.querySelector('.markdown-math[data-display="block"] .katex-display')).not.toBeNull();
  });

  it("edits the TeX in a field in place, and renders it again on blur", async () => {
    const user = userEvent.setup();
    const { container, onChange } = await renderEditor("Area: $x^2$.\n");
    await waitFor(() => expect(container.querySelector(".markdown-math .katex")).not.toBeNull());

    await user.click(container.querySelector<HTMLElement>(".markdown-math")!);
    const field = screen.getByRole("textbox", { name: "TeX" });
    expect(field).toHaveValue("x^2");
    await user.clear(field);
    await user.type(field, "y^3");
    fireEvent.blur(field);

    await waitFor(() => expect(onChange.mock.lastCall?.[0]).toBe("Area: $y^3$.\n"));
    await waitFor(() => expect(container.querySelector(".markdown-math .katex")).not.toBeNull());
    expect(screen.queryByRole("textbox", { name: "TeX" })).not.toBeInTheDocument();
  });

  it("renders again on Escape, keeping what was typed", async () => {
    const user = userEvent.setup();
    const { container, onChange } = await renderEditor("$$\nx\n$$\n");
    await waitFor(() => expect(container.querySelector(".markdown-math .katex")).not.toBeNull());

    await user.click(container.querySelector<HTMLElement>(".markdown-math")!);
    await user.type(screen.getByRole("textbox", { name: "TeX" }), "+1{Escape}");

    await waitFor(() => expect(onChange.mock.lastCall?.[0]).toBe("$$\nx+1\n$$\n"));
    expect(screen.queryByRole("textbox", { name: "TeX" })).not.toBeInTheDocument();
  });

  it("shows TeX that fails to render as its source, with KaTeX's message", async () => {
    const { container } = await renderEditor("Bad: $\\frac$.\n");

    await waitFor(() => expect(container.querySelector(".markdown-math[data-error]")).not.toBeNull());
    const math = container.querySelector<HTMLElement>(".markdown-math")!;
    expect(math).toHaveTextContent("\\frac");
    expect(math.title).toMatch(/KaTeX parse error/);
  });
});

describe("MarkdownEditor footnotes", () => {
  const NOTE = "First[^b] and second[^a] and again[^b].\n\n[^a]: Alpha text.\n\n[^b]: Beta text.\n";

  it("numbers references in order of appearance, with the footnote's text as a tooltip", async () => {
    const { container } = await renderEditor(NOTE);

    const references = [...container.querySelectorAll<HTMLElement>(".markdown-footnote-ref")];
    expect(references.map((reference) => reference.textContent)).toEqual(["1", "2", "1"]);
    expect(references[0]!.title).toBe("Beta text.");
    expect(references[1]!.title).toBe("Alpha text.");
  });

  it("scrolls to the definition when a reference is clicked", async () => {
    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView;
    const { container } = await renderEditor(NOTE);

    fireEvent.click(container.querySelector(".markdown-footnote-ref")!);

    expect(scrollIntoView).toHaveBeenCalled();
    expect(scrollIntoView.mock.contexts[0]).toBe(
      container.querySelector('dl[data-type="footnote_definition"][data-label="b"]'),
    );
  });
});

describe("MarkdownEditor code blocks", () => {
  it("shows the fence's language in the picker, and writes the choice as its tag", async () => {
    const user = userEvent.setup();
    const { onChange } = await renderEditor("```py\nprint(1)\n```\n");

    const picker = screen.getByRole("combobox", { name: "Language" });
    expect(within(picker).getByRole("option", { selected: true })).toHaveTextContent("Python");

    await user.selectOptions(picker, "JavaScript");
    await waitFor(() => expect(onChange.mock.lastCall?.[0]).toBe("```javascript\nprint(1)\n```\n"));

    await user.selectOptions(picker, "Plain Text");
    await waitFor(() => expect(onChange.mock.lastCall?.[0]).toBe("```\nprint(1)\n```\n"));
  });

  it("keeps a tag it has no grammar for, and shows the code plain", async () => {
    const { container } = await renderEditor("```made-up\nplain words\n```\n");

    const picker = screen.getByRole("combobox", { name: "Language" });
    expect(within(picker).getByRole("option", { selected: true })).toHaveTextContent("made-up");
    expect(container.querySelector("pre [class^='tok-']")).toBeNull();
  });

  it("highlights the code once its language has loaded", async () => {
    const { container } = await renderEditor("```javascript\nconst answer = 42;\n```\n");

    await waitFor(() => expect(container.querySelector("pre .tok-keyword")).toHaveTextContent("const"), {
      timeout: 5000,
    });
  });

  it("copies the code", async () => {
    const user = userEvent.setup();
    const copyText = vi.fn().mockResolvedValue(true);
    await renderEditor("```\nline one\nline two\n```\n", copyText);

    await user.click(screen.getByRole("button", { name: "Copy Code" }));

    expect(copyText).toHaveBeenCalledWith("line one\nline two");
    await waitFor(() => expect(screen.getByRole("button", { name: "Copied" })).toBeInTheDocument());
  });
});
