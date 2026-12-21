import { LanguageDescription } from "@codemirror/language";
import { languages } from "@codemirror/language-data";
import { classHighlighter, highlightTree } from "@lezer/highlight";
import type { Node } from "@milkdown/prose/model";
import { Plugin, PluginKey } from "@milkdown/prose/state";
import { Decoration, DecorationSet, type EditorView } from "@milkdown/prose/view";
import { $prose } from "@milkdown/utils";

import { t } from "../../../i18n";
import { isWithin, label, setAttrs, type NodeViewFactory } from "./view-kit";

/**
 * The grammar a fence's language tag names, by a language's name, one of its aliases, or one of its
 * file extensions, such as `py`, if Vista has one.
 */
function languageOf(tag: string): LanguageDescription | null {
  if (!tag) {
    return null;
  }
  return (
    LanguageDescription.matchLanguageName(languages, tag, false) ??
    languages.find((language) => language.extensions.includes(tag.toLowerCase())) ??
    null
  );
}

/** The tag a language is written with when picked: its name in lower case, or an alias when the name has a space. */
function tagOf(language: LanguageDescription): string {
  const name = language.name.toLowerCase();
  if (!/\s/.test(name)) {
    return name;
  }
  return language.alias.find((alias) => !/\s/.test(alias)) ?? name.replace(/\s+/g, "-");
}

const SORTED_LANGUAGES = [...languages].sort((a, b) => a.name.localeCompare(b.name, "en"));

interface Span {
  from: number;
  to: number;
  className: string;
}

/** Highlighted spans by code block, kept while the block is unchanged; only blocks whose grammar has loaded. */
const spansByBlock = new WeakMap<Node, Span[]>();

function highlight(doc: Node, onLoad: (language: LanguageDescription) => void): DecorationSet {
  const decorations: Decoration[] = [];
  doc.descendants((node, position) => {
    if (node.type.name !== "code_block") {
      return true;
    }
    let spans = spansByBlock.get(node);
    if (!spans) {
      const language = languageOf(String(node.attrs.language ?? ""));
      if (!language) {
        return false;
      }
      if (!language.support) {
        onLoad(language);
        return false;
      }
      const found: Span[] = [];
      const tree = language.support.language.parser.parse(node.textContent);
      highlightTree(tree, classHighlighter, (from, to, className) => found.push({ from, to, className }));
      spans = found;
      spansByBlock.set(node, spans);
    }
    const start = position + 1;
    for (const { from, to, className } of spans) {
      decorations.push(Decoration.inline(start + from, start + to, { class: className }));
    }
    return false;
  });
  return DecorationSet.create(doc, decorations);
}

const highlightKey = new PluginKey<DecorationSet>("vista-code-highlight");

/**
 * Highlights code blocks with CodeMirror's grammar for their language, loading each grammar the
 * first time a block uses it, so a note without code loads none.
 */
export const codeHighlighting = $prose(() => {
  let editorView: EditorView | null = null;
  const loading = new Set<LanguageDescription>();
  const loadGrammar = async (language: LanguageDescription) => {
    try {
      await language.load();
    } catch (error) {
      console.error(`Failed to load the ${language.name} grammar:`, error);
      return;
    }
    if (editorView && !editorView.isDestroyed) {
      editorView.dispatch(editorView.state.tr.setMeta(highlightKey, "loaded"));
    }
  };
  const load = (language: LanguageDescription) => {
    if (!loading.has(language)) {
      loading.add(language);
      void loadGrammar(language);
    }
  };
  return new Plugin<DecorationSet>({
    key: highlightKey,
    state: {
      init: (_config, state) => highlight(state.doc, load),
      apply: (tr, spans) => (tr.docChanged || tr.getMeta(highlightKey) ? highlight(tr.doc, load) : spans),
    },
    props: { decorations: (state) => highlightKey.getState(state) },
    view: (view) => {
      editorView = view;
      return {
        destroy: () => {
          editorView = null;
        },
      };
    },
  });
});

/**
 * Draws a code block with a language picker and a Copy button at its top right. The picker lists
 * Plain Text and the languages Vista highlights, and the fence's tag is kept as written until a
 * language is picked; a tag Vista has no grammar for is listed as it is.
 *
 * @param getCopyText - Returns the function that copies text, or nothing where there's none.
 */
export function createCodeBlockView(
  getCopyText: () => ((text: string) => Promise<boolean>) | undefined,
): NodeViewFactory {
  return (initialNode, view, getPos) => {
    let node = initialNode;
    let copiedTimer: ReturnType<typeof setTimeout> | undefined;
    const dom = document.createElement("div");
    const tools = document.createElement("div");
    const picker = document.createElement("select");
    const copy = document.createElement("button");
    const pre = document.createElement("pre");
    const contentDOM = document.createElement("code");

    dom.className = "markdown-code";
    tools.className = "markdown-code-tools";
    tools.setAttribute("contenteditable", "false");
    picker.className = "markdown-code-language select sm soft edgeless text-xs [--ui-radius:6px]";
    label(picker, "markdown.language");
    copy.type = "button";
    copy.className = "markdown-code-copy";
    tools.append(picker, copy);
    pre.append(contentDOM);
    dom.append(tools, pre);

    const showCopy = (isCopied: boolean) => {
      // Written as markup, fixed literals, so the icon build finds each tag and inlines its SVG.
      copy.hidden = !getCopyText();
      copy.innerHTML = isCopied
        ? '<i class="ic-check" aria-hidden="true"></i>'
        : '<i class="ic-copy" aria-hidden="true"></i>';
      label(copy, isCopied ? "markdown.copied" : "markdown.copyCode");
      copy.title = copy.getAttribute("aria-label") ?? "";
    };
    showCopy(false);

    const option = (value: string, text: string) => {
      const element = document.createElement("option");
      element.value = value;
      element.textContent = text;
      return element;
    };
    const render = () => {
      const tag = String(node.attrs.language ?? "");
      const language = languageOf(tag);
      pre.dataset.language = tag;
      const plain = option("", t("markdown.plainText"));
      plain.dataset.i18nText = "markdown.plainText";
      const options = [plain, ...SORTED_LANGUAGES.map((each) => option(each.name, each.name))];
      if (tag && !language) {
        options.splice(1, 0, option(`tag:${tag}`, tag));
      }
      picker.replaceChildren(...options);
      picker.value = language ? language.name : tag ? `tag:${tag}` : "";
    };
    render();

    picker.addEventListener("change", () => {
      const language = languages.find((each) => each.name === picker.value);
      if (picker.value.startsWith("tag:")) {
        return;
      }
      setAttrs(view, getPos, { language: language ? tagOf(language) : "" });
    });
    const copyCode = async () => {
      // The app's copy reports its own failure, so a failed copy only leaves the button as it was.
      if (await getCopyText()?.(node.textContent)) {
        showCopy(true);
        clearTimeout(copiedTimer);
        copiedTimer = setTimeout(() => showCopy(false), 1500);
      }
    };
    copy.addEventListener("click", () => void copyCode());

    return {
      dom,
      contentDOM,
      update: (updated) => {
        if (updated.type !== node.type) {
          return false;
        }
        const isSame = updated.attrs.language === node.attrs.language;
        node = updated;
        if (!isSame) {
          render();
        }
        return true;
      },
      stopEvent: (event) => isWithin(tools, event),
      ignoreMutation: (mutation) =>
        tools.contains(mutation.target) || (mutation.type === "attributes" && mutation.target === pre),
      destroy: () => clearTimeout(copiedTimer),
    };
  };
}
