import {
  defaultValueCtx,
  Editor,
  editorViewCtx,
  editorViewOptionsCtx,
  nodeViewCtx,
  preserveSourceCtx,
  rootCtx,
} from "@milkdown/core";
import { history } from "@milkdown/plugin-history";
import { listener, listenerCtx } from "@milkdown/plugin-listener";
import { NodeSelection } from "@milkdown/prose/state";
import { useEffect, useId, useRef, useState, type RefObject } from "react";

import { joinFrontMatter, splitFrontMatter } from "../../domain/search/front-matter";
import { t, useLocale } from "../../i18n";
import type { DomMatch, RenderedTextEditor } from "./dom-find";
import { FrontMatterProperties } from "./front-matter-properties";
import { blockPlugins, blockViews, markdownSyntax, relabel } from "./markdown-blocks";
import { clipboardPlugins, type AddImage } from "./markdown-clipboard";
import { runFormatAction } from "./markdown-menus/actions";
import {
  createChromeController,
  createViewStore,
  MarkdownChrome,
  MarkdownOutline,
  scrollToHeading,
} from "./markdown-menus/chrome";
import { menuPlugins } from "./markdown-menus/plugins";
import { registerRichTextEditor } from "./markdown-menus/registry";

interface MarkdownEditorProps {
  /** Markdown content used to seed the editor when it mounts. */
  content: string;
  /** Callback fired with the serialized Markdown whenever the document changes. */
  onChange: (newContent: string) => void;
  /** Called once the editor has rendered the document, which happens after mount. */
  onReady?: () => void;
  /**
   * Loads an image the document links to, by its source as written. Returns a URL to show as is, the
   * file's contents to show through an object URL, or null when there is nothing to show. Without
   * it, images show their placeholder.
   */
  loadImage?: (src: string) => Promise<string | Blob | null>;
  /**
   * Whether a front matter the note starts with shows above the text, as properties edited in place.
   * Shown or not, it is kept out of the editor and written back as it was. Shown by default.
   */
  showFrontMatter?: boolean;
  /** Switches the tab to the raw view, offered for front matter the properties can't edit. */
  onEditRaw?: () => void;
  /** The properties shown as their text by Edit as Text, kept by the owner of the tab; see `FrontMatterProperties`. */
  propertiesShownAsText?: Set<string>;
  /** Set to the editor once it has rendered the document, so the find bar can replace text in it. */
  textEditorRef?: RefObject<RenderedTextEditor | null>;
  /** Copies text, such as a code block's, reporting whether it was copied. Without it, code blocks offer no Copy. */
  copyText?: (text: string) => Promise<boolean>;
  /**
   * Saves an image file pasted or dropped into the note, returning the source to insert it with, or
   * null when it isn't added, having said why. Without it, files paste and drop as the browser would.
   */
  onAddImage?: AddImage;
  /** The note's workspace-relative path, which a relative link resolves from. */
  documentPath?: string;
  /**
   * Opens a link's destination: a web address, or a file in the workspace, as written in the note.
   * A link to one of this note's own headings scrolls to it without it. Without it, other links show no Open.
   */
  onOpenLink?: (href: string) => void;
  /**
   * A heading to scroll to once the note shows, by the anchor a `#fragment` names it with, as a link
   * opening the note asks. Scrolled to once, then `onHeadingApplied` is called.
   */
  pendingHeading?: string | null;
  onHeadingApplied?: () => void;
}

/*
 * ProseMirror node view types, derived from the slice Milkdown uses to register them. The
 * `@milkdown/prose` package that declares them is not a direct dependency of this package.
 */
type NodeViewEntry = ReturnType<typeof nodeViewCtx._typeInfo>[number];
type NodeViewConstructor = NodeViewEntry[1];
type ProseNode = Parameters<NodeViewConstructor>[0];
type ProseEditorView = Parameters<NodeViewConstructor>[1];
type ProseGetPos = Parameters<NodeViewConstructor>[2];
type ProseNodeView = ReturnType<NodeViewConstructor>;

/** Task list items carry a non-null `checked` attribute; plain list items carry `null`. */
function isTaskItem(node: ProseNode): boolean {
  return node.attrs.checked !== null;
}

function writeListItemAttributes(dom: HTMLElement, node: ProseNode): void {
  dom.dataset.label = node.attrs.label;
  dom.dataset.listType = node.attrs.listType;
  dom.dataset.spread = String(node.attrs.spread);
}

/**
 * Renders a `list_item` node, swapping in a checkbox view for GFM task items.
 *
 * Milkdown keeps the checked state on the node, so the checkbox must dispatch a transaction
 * instead of only changing the DOM. Otherwise the Markdown serializer and the dirty state would
 * never see the change.
 */
function createListItemView(node: ProseNode, view: ProseEditorView, getPos: ProseGetPos): ProseNodeView {
  return isTaskItem(node) ? createTaskItemView(node, view, getPos) : createPlainItemView(node);
}

/**
 * Mirrors the commonmark `list_item` markup. ProseMirror cannot decline a node view, so plain
 * items are rendered here instead of falling back to `toDOM`.
 */
function createPlainItemView(initialNode: ProseNode): ProseNodeView {
  const dom = document.createElement("li");
  writeListItemAttributes(dom, initialNode);

  return {
    dom,
    contentDOM: dom,
    update: (updated) => {
      if (isTaskItem(updated)) {
        return false;
      }
      writeListItemAttributes(dom, updated);
      return true;
    },
  };
}

function createTaskItemView(initialNode: ProseNode, view: ProseEditorView, getPos: ProseGetPos): ProseNodeView {
  let node = initialNode;
  const dom = document.createElement("li");
  const control = document.createElement("span");
  const checkbox = document.createElement("input");
  const contentDOM = document.createElement("div");

  dom.className = "task-list-item";
  dom.dataset.itemType = "task";
  // Non-editable so the checkbox is interactive inside the editable region and never receives text.
  control.className = "task-list-item-control";
  control.setAttribute("contenteditable", "false");
  checkbox.type = "checkbox";
  checkbox.className = "checkbox";
  control.append(checkbox);
  contentDOM.className = "task-list-item-content";
  dom.append(control, contentDOM);

  const render = (current: ProseNode) => {
    writeListItemAttributes(dom, current);
    dom.dataset.checked = String(current.attrs.checked);
    checkbox.checked = current.attrs.checked === true;
    labelTaskCheckbox(checkbox);
  };
  render(node);

  // `change` fires after the native toggle, so the transaction stores the value the user chose.
  checkbox.addEventListener("change", () => {
    const position = getPos();
    const current = position === undefined ? null : view.state.doc.nodeAt(position);
    if (position === undefined || !current) {
      render(node);
      return;
    }
    view.dispatch(view.state.tr.setNodeMarkup(position, undefined, { ...current.attrs, checked: checkbox.checked }));
  });

  return {
    dom,
    contentDOM,
    update: (updated) => {
      if (!isTaskItem(updated)) {
        return false;
      }
      node = updated;
      render(updated);
      return true;
    },
    // Keeps ProseMirror from treating the checkbox's own DOM changes or clicks as document edits.
    ignoreMutation: (mutation) =>
      control.contains(mutation.target) || (mutation.type === "attributes" && mutation.target === dom),
    stopEvent: (event) => event.target instanceof Node && control.contains(event.target),
  };
}

/** Caches each image source's URL for one editor, and revokes the object URLs it made. */
interface ImageLoader {
  load: (src: string) => Promise<string | null>;
  dispose: () => void;
}

function createImageLoader(getLoad: () => MarkdownEditorProps["loadImage"]): ImageLoader {
  const urls = new Map<string, Promise<string | null>>();
  const objectUrls: string[] = [];
  let isDisposed = false;

  const resolve = async (src: string): Promise<string | null> => {
    let loaded: string | Blob | null | undefined;
    try {
      loaded = await getLoad()?.(src);
    } catch (err) {
      console.error(`Failed to load image "${src}":`, err);
      return null;
    }
    if (!(loaded instanceof Blob)) {
      return loaded ?? null;
    }
    if (isDisposed) {
      return null;
    }
    const url = URL.createObjectURL(loaded);
    objectUrls.push(url);
    return url;
  };

  return {
    load: (src) => {
      let url = urls.get(src);
      if (!url) {
        url = resolve(src);
        urls.set(src, url);
      }
      return url;
    },
    dispose: () => {
      isDisposed = true;
      for (const url of objectUrls) {
        URL.revokeObjectURL(url);
      }
    },
  };
}

/**
 * Renders an `image` node from the image loader, since a relative source means nothing to the
 * webview. The node's attributes, and so the Markdown, stay as written. An image that cannot be
 * shown becomes a placeholder naming it.
 */
function createImageView(
  initialNode: ProseNode,
  { view, getPos, loader }: { view: ProseEditorView; getPos: ProseGetPos; loader: ImageLoader },
): ProseNodeView {
  let node = initialNode;
  const dom = document.createElement("span");
  dom.className = "markdown-image";
  // A press selects the image, which shows its popover; the editor would find the image from the
  // layout, and could start a drag or a text selection instead.
  dom.addEventListener("mousedown", (event) => {
    const position = getPos();
    if (event.button !== 0 || event.ctrlKey || event.metaKey || position === undefined) {
      return;
    }
    event.preventDefault();
    view.focus();
    view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, position)));
  });

  const showPlaceholder = (current: ProseNode) => {
    const placeholder = document.createElement("span");
    const label = document.createElement("span");
    placeholder.className = "markdown-image-placeholder";
    placeholder.setAttribute("role", "img");
    const name = current.attrs.alt || current.attrs.src || "";
    placeholder.dataset.imageName = name;
    labelImagePlaceholder(placeholder);
    placeholder.title = current.attrs.src;
    // Written as markup, a fixed literal with nothing from the document in it, so the icon build
    // finds the tag and inlines its SVG; an element made with createElement is never rewritten.
    placeholder.innerHTML = '<i class="ic-image-off" aria-hidden="true"></i>';
    label.textContent = name || t("markdown.image");
    label.setAttribute("aria-hidden", "true");
    placeholder.append(label);
    dom.replaceChildren(placeholder);
  };

  const render = (current: ProseNode) => {
    const img = document.createElement("img");
    img.alt = current.attrs.alt;
    if (current.attrs.title) {
      img.title = current.attrs.title;
    }
    img.addEventListener("error", () => {
      if (node === current) {
        showPlaceholder(current);
      }
    });
    dom.replaceChildren(img);
    const show = async () => {
      const url = await loader.load(current.attrs.src);
      if (node !== current) {
        return;
      }
      if (url) {
        img.src = url;
      } else {
        showPlaceholder(current);
      }
    };
    void show();
  };
  render(node);

  return {
    dom,
    update: (updated) => {
      if (updated.type !== node.type) {
        return false;
      }
      const isSame = ["src", "alt", "title"].every((attr) => updated.attrs[attr] === node.attrs[attr]);
      node = updated;
      if (!isSame) {
        render(updated);
      }
      return true;
    },
    ignoreMutation: () => true,
    stopEvent: (event) => event.type === "mousedown",
  };
}

/**
 * Lets the find bar replace text in the editor. A match is replaced only where the document holds
 * the text shown, so text the view adds, such as a note's properties or an image's name, is left
 * alone. Every replacement is one transaction, so one Undo takes it back, and each keeps the
 * formatting of the text it replaces.
 *
 * @param getView - Returns the editor's view.
 * @returns The editor, as the find bar uses it.
 */
function createTextEditor(getView: () => ProseEditorView): RenderedTextEditor {
  const locate = (view: ProseEditorView, match: DomMatch): { from: number; to: number } | null => {
    if (!("range" in match) || !view.dom.contains(match.range.startContainer)) {
      return null;
    }
    const { range } = match;
    try {
      const from = view.posAtDOM(range.startContainer, range.startOffset);
      const to = view.posAtDOM(range.endContainer, range.endOffset);
      return view.state.doc.textBetween(from, to) === range.toString() ? { from, to } : null;
    } catch {
      // A node ProseMirror doesn't describe, such as one a node view drew.
      return null;
    }
  };
  return {
    canReplace: (match) => locate(getView(), match) !== null,
    replace: (edits) => {
      const view = getView();
      // Every position is read before the document changes; the last goes first, so the others hold.
      const spans = edits
        .flatMap(({ match, text }) => {
          const at = locate(view, match);
          return at ? [{ ...at, text }] : [];
        })
        .sort((a, b) => b.from - a.from);
      if (spans.length === 0) {
        return;
      }
      const { tr } = view.state;
      for (const { from, to, text } of spans) {
        // An empty replacement deletes only the match's text; `insertText` would delete the whole range's structure.
        if (text === "") {
          tr.delete(from, to);
        } else {
          tr.insertText(text, from, to);
        }
      }
      view.dispatch(tr.scrollIntoView());
    },
  };
}

/**
 * WYSIWYG Markdown editor backed by Milkdown, rendering and editing formatted content in place.
 *
 * The editor owns its document once mounted: `content` only seeds the initial value, and edits
 * are reported through `onChange` rather than synchronized back from later `content` updates.
 * Callers that need the view to reflect a different document (such as switching the active file)
 * must remount this component, for example with a React `key`.
 *
 * @param props - MarkdownEditor properties.
 * @returns Editable rendered Markdown surface.
 */
export function MarkdownEditor({
  content,
  onChange,
  onReady,
  loadImage,
  showFrontMatter = true,
  onEditRaw,
  propertiesShownAsText,
  textEditorRef,
  copyText,
  onAddImage,
  documentPath,
  onOpenLink,
  pendingHeading,
  onHeadingApplied,
}: MarkdownEditorProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const columnRef = useRef<HTMLDivElement>(null);
  const [store] = useState(createViewStore);
  const [controller] = useState(createChromeController);
  const slashMenuId = `${useId()}slash`;
  const [isReady, setIsReady] = useState(false);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const onReadyRef = useRef(onReady);
  onReadyRef.current = onReady;
  const loadImageRef = useRef(loadImage);
  loadImageRef.current = loadImage;
  const copyTextRef = useRef(copyText);
  copyTextRef.current = copyText;
  const onAddImageRef = useRef(onAddImage);
  onAddImageRef.current = onAddImage;
  // The editor is seeded once, on mount, so the effect below reads the content from the first render.
  // The commonmark parser would read front matter as a rule and a heading, and write it back as
  // them, so the editor gets only the text after it, and every change is joined to it unchanged.
  const [note] = useState(() => splitFrontMatter(content));
  const initialContentRef = useRef(note ? note.body : content);
  const [frontMatter, setFrontMatter] = useState(note?.block ?? "");
  const frontMatterRef = useRef(frontMatter);
  // The text after the front matter as last written: as opened until the editor reports a change,
  // so an edit to the properties leaves the rest of the note as it was.
  const bodyRef = useRef(initialContentRef.current);

  useEffect(() => {
    const host = rootRef.current;
    if (!host) {
      return;
    }
    // Each editor gets its own element, removed as soon as the editor goes: creating and destroying
    // an editor both take a moment, so an editor being replaced, such as on a tab switch or by
    // StrictMode's second mount, would otherwise show beside the new one until it is gone.
    const root = document.createElement("div");
    host.append(root);

    const imageLoader = createImageLoader(() => loadImageRef.current);
    const editor = Editor.make()
      .config((ctx) => {
        ctx.set(rootCtx, root);
        ctx.set(defaultValueCtx, initialContentRef.current);
        // Only the blocks edited are written again; the rest of the note stays as it was read.
        ctx.set(preserveSourceCtx, true);
        // A function, so each update names the editor in the interface language in use.
        ctx.set(editorViewOptionsCtx, { attributes: () => ({ "aria-label": t("markdown.editor") }) });
        // Appended, not passed as `nodeViews` in editorViewOptionsCtx: core spreads that option
        // over its own node views, so it would replace them.
        const listItemView: NodeViewEntry = ["list_item", createListItemView];
        const imageView: NodeViewEntry = [
          "image",
          (node, view, getPos) => createImageView(node, { view, getPos, loader: imageLoader }),
        ];
        ctx.update(nodeViewCtx, (views) => [
          ...views,
          listItemView,
          imageView,
          ...blockViews(() => copyTextRef.current),
        ]);
        ctx.get(listenerCtx).markdownUpdated((_ctx, markdown) => {
          bodyRef.current = markdown;
          onChangeRef.current(joinFrontMatter(frontMatterRef.current, markdown));
        });
      })
      // First, so the slash menu's keys come before the editor's own, as Enter choosing an item rather than splitting the line.
      .use(menuPlugins({ onUpdate: store.set, ui: controller, slashMenuId }))
      .use(markdownSyntax)
      .use(clipboardPlugins(() => onAddImageRef.current))
      .use(blockPlugins)
      .use(history)
      .use(listener);

    let isMounted = true;
    let unregister = () => {};
    let flush = () => {};
    const textEditor = createTextEditor(() => editor.action((ctx) => ctx.get(editorViewCtx)));
    const createEditor = async () => {
      try {
        await editor.create();
        if (isMounted) {
          if (textEditorRef) {
            textEditorRef.current = textEditor;
          }
          const view = editor.action((ctx) => ctx.get(editorViewCtx));
          flush = () => editor.action((ctx) => ctx.get(listenerCtx).flush());
          unregister = registerRichTextEditor(view.dom, {
            runFormat: (id) => runFormatAction(view, id, { source: "command", ui: controller }),
            flush,
          });
          setIsReady(true);
          onReadyRef.current?.();
        }
      } catch (error) {
        console.error("Failed to create Markdown editor", error);
      }
    };
    void createEditor();

    return () => {
      isMounted = false;
      // An edit made just before the editor goes, such as on a tab switch, would be dropped with it.
      flush();
      unregister();
      store.clear();
      if (textEditorRef?.current === textEditor) {
        textEditorRef.current = null;
      }
      root.remove();
      imageLoader.dispose();
      const destroyEditor = async () => {
        try {
          await editor.destroy();
        } catch (error) {
          // The editor is leaving the screen, so nothing shown depends on it any more.
          console.warn("Failed to destroy Markdown editor", error);
        }
      };
      void destroyEditor();
    };
    // Intentionally runs once per mount: `content` only seeds the initial document, and the
    // parent remounts this component (via `key`) when a different document should be shown.
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- the ref object is the parent's, stable for the editor's life
  }, []);

  useEffect(() => {
    const view = store.view;
    if (isReady && view && pendingHeading) {
      scrollToHeading(view, pendingHeading);
      onHeadingApplied?.();
    }
  }, [isReady, onHeadingApplied, pendingHeading, store]);

  // The editor writes these names into its DOM itself, so a language change rewrites them there.
  const locale = useLocale();
  const shownLocaleRef = useRef(locale);
  useEffect(() => {
    const root = rootRef.current;
    if (!root || shownLocaleRef.current === locale) {
      return;
    }
    shownLocaleRef.current = locale;
    root.querySelector(".ProseMirror")?.setAttribute("aria-label", t("markdown.editor"));
    for (const checkbox of root.querySelectorAll<HTMLInputElement>(".task-list-item-control > input")) {
      labelTaskCheckbox(checkbox);
    }
    for (const placeholder of root.querySelectorAll<HTMLElement>(".markdown-image-placeholder")) {
      labelImagePlaceholder(placeholder);
    }
    relabel(root);
  }, [locale]);

  return (
    <div ref={scrollRef} className="markdown-editor h-full w-full overflow-x-hidden overflow-y-auto px-12 pt-14 pb-8">
      <MarkdownOutline store={store} scrollRef={scrollRef} />
      {frontMatter && showFrontMatter && (
        <FrontMatterProperties
          block={frontMatter}
          onChange={(block) => {
            frontMatterRef.current = block;
            setFrontMatter(block);
            onChangeRef.current(joinFrontMatter(block, bodyRef.current));
          }}
          onEditRaw={onEditRaw}
          shownAsText={propertiesShownAsText}
        />
      )}
      <div ref={columnRef} className="relative mx-auto max-w-[700px]">
        <div ref={rootRef} />
        <MarkdownChrome
          store={store}
          controller={controller}
          slashMenuId={slashMenuId}
          scrollRef={scrollRef}
          columnRef={columnRef}
          documentPath={documentPath}
          onOpenLink={onOpenLink}
        />
      </div>
    </div>
  );
}

function labelTaskCheckbox(checkbox: HTMLInputElement): void {
  checkbox.setAttribute("aria-label", checkbox.checked ? t("markdown.markNotDone") : t("markdown.markDone"));
}

function labelImagePlaceholder(placeholder: HTMLElement): void {
  const name = placeholder.dataset.imageName || t("markdown.image");
  placeholder.setAttribute("aria-label", t("markdown.imageNotShown", { name }));
}
