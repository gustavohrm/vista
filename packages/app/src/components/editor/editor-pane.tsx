import { useCallback, useMemo, useRef, useState, type ReactNode } from "react";

import type { EditorSettings } from "../../domain/settings";
import { getViewer } from "../../domain/viewers";
import { t } from "../../i18n";
import type { OpenDocument } from "../../state/documents";
import { tableKey, type TableStore } from "../../state/tables";
import { Menu, type MenuEntry } from "../menu/menu";
import { CsvTableEditor, type TableStatus } from "./csv-table-editor";
import type { TableSession } from "./csv-table/table-session";
import { createDomFindTarget, type RenderedTextEditor } from "./dom-find";
import { FindBar, type FindMode } from "./find-bar";
import type { FindTarget } from "./find-target";
import { MarkdownEditor } from "./markdown-editor";
import { RawEditor } from "./raw-editor";
import type { CursorInfo, EditorPosition, RawEditorStateCache } from "./raw-editor";

/** An open find bar. */
export interface FindRequest {
  mode: FindMode;
  /** Bumped each time find is requested, so the bar takes focus again. */
  focusRequest: number;
}

interface EditorPaneProps {
  platform: string;
  /** The active tab's document, or null when no tab is open. */
  document: OpenDocument | null;
  /** Called with the key of the tab edited, which may no longer be the one shown, and its new text. */
  onContentChange: (key: string, newContent: string) => void;
  /** Called with the active tab's key when its raw editor cursor or selection moves. */
  onCursorChange: (key: string, cursor: CursorInfo) => void;
  /** Called with the active tab's key when vim's mode changes, and with null when vim goes off. */
  onVimModeChange: (key: string, mode: string | null) => void;
  /** Raw editor state of each open tab, kept by the owner of the tabs. */
  rawEditorStates: RawEditorStateCache;
  /** App command shortcuts that the raw editor leaves to the commands layer. */
  reservedShortcuts: readonly string[];
  editorSettings: EditorSettings;
  /** The open find bar, or null when it is closed. */
  find: FindRequest | null;
  onFindClose: () => void;
  /** A position in the active document to move the raw editor's cursor to. */
  pendingJump: EditorPosition | null;
  onJumpApplied: () => void;
  /** Opens a link in a Markdown note, as `MarkdownEditor` describes. */
  onOpenLink?: (href: string) => void;
  /** A heading the rich Markdown view scrolls to once it shows, by its anchor; see `MarkdownEditor`. */
  pendingHeading?: string | null;
  /** Called once the rich view has scrolled to `pendingHeading`. */
  onHeadingApplied?: () => void;
  /** Items of the editor's right-click menu. */
  contextMenuItems: readonly MenuEntry[];
  /** The clipboard items the CSV table's right-click menu starts with. */
  tableClipboardMenuItems?: readonly MenuEntry[];
  /** Where each CSV file's alignments, widths, and wrapped columns are kept on the device. */
  tableStore?: TableStore;
  /** Called with the CSV table's rows under a filter and selection figures, and with null when it goes. */
  onTableStatusChange?: (status: TableStatus | null) => void;
  /** Loads an image a Markdown document links to; see `MarkdownEditor`. */
  loadImage?: (src: string) => Promise<string | Blob | null>;
  /** Whether a Markdown note's front matter shows above its rich text; see `MarkdownEditor`. */
  showFrontMatter?: boolean;
  /** Switches the active tab to the raw view; see `MarkdownEditor`. */
  onEditRaw?: () => void;
  /** Copies text, such as a code block's; see `MarkdownEditor`. */
  copyText?: (text: string) => Promise<boolean>;
  /** Saves an image file pasted or dropped into a note; see `MarkdownEditor`. */
  onAddImage?: (file: File) => Promise<string | null>;
  /** The properties each open tab shows as their text, by tab key, kept by the owner of the tabs; see `MarkdownEditor`. */
  propertiesShownAsText?: Map<string, Set<string>>;
  /** What each open tab keeps of its CSV table, by tab key, kept by the owner of the tabs; see `CsvTableEditor`. */
  tableSessions?: Map<string, TableSession>;
  /** Shown in place of an editor while no tab is open. */
  emptyState?: ReactNode;
}

/** Hosts the find bar and the active document's editor. */
export function EditorPane({
  platform,
  document: doc,
  onContentChange,
  onCursorChange,
  onVimModeChange,
  rawEditorStates,
  reservedShortcuts,
  editorSettings,
  find,
  onFindClose,
  pendingJump,
  onJumpApplied,
  onOpenLink,
  pendingHeading,
  onHeadingApplied,
  contextMenuItems,
  tableClipboardMenuItems,
  tableStore,
  onTableStatusChange,
  loadImage,
  showFrontMatter,
  onEditRaw,
  copyText,
  onAddImage,
  propertiesShownAsText,
  tableSessions,
  emptyState,
}: EditorPaneProps) {
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number } | null>(null);
  const rawFindTargetRef = useRef<FindTarget>(null);
  const renderedViewRef = useRef<HTMLDivElement>(null);
  // The table's find target, set by the CSV table while it is shown: it searches every record, drawn or not.
  const tableFindTargetRef = useRef<FindTarget>(null);
  // The rendered view's editor, set by the Markdown editor while it is shown.
  const renderedEditorRef = useRef<RenderedTextEditor>(null);
  const renderedFindTarget = useMemo(
    () =>
      createDomFindTarget(
        () => renderedViewRef.current,
        () => renderedEditorRef.current,
      ),
    [],
  );
  // The Markdown editor renders its text after mounting; counting each render lets an open find bar search again.
  const [markdownRenders, setMarkdownRenders] = useState(0);
  // A filter that changes which rows the table shows changes what an open find bar finds there.
  const [tableFilterChanges, setTableFilterChanges] = useState(0);
  const handleTableShownRowsChange = useCallback(() => setTableFilterChanges((count) => count + 1), []);
  const enriched = doc?.viewMode === "enriched" ? getViewer(doc.extension).enriched : undefined;
  const isRawShown = enriched === undefined;
  const getFindTarget = useCallback(
    () =>
      isRawShown
        ? rawFindTargetRef.current
        : enriched === "csv-table"
          ? tableFindTargetRef.current
          : renderedFindTarget,
    [enriched, isRawShown, renderedFindTarget],
  );

  const docKey = doc?.key;
  const handleChange = useCallback(
    (newContent: string) => {
      if (docKey !== undefined) {
        onContentChange(docKey, newContent);
      }
    },
    [docKey, onContentChange],
  );

  if (!doc) {
    return (
      <main role="main" data-platform={platform} className="text-text flex min-h-0 flex-1 flex-col overflow-hidden">
        {emptyState}
      </main>
    );
  }

  return (
    <main role="main" data-platform={platform} className="text-text flex flex-1 flex-col overflow-hidden">
      <div
        className="relative flex-1 overflow-hidden"
        onContextMenu={(event) => {
          // Shift keeps the browser's own menu, for spelling suggestions and the like.
          if (event.shiftKey) {
            return;
          }
          event.preventDefault();
          // The menu acts on the focused element, so it must be the field under the pointer.
          const field = (event.target as Element).closest<HTMLElement>(
            "input, textarea, [contenteditable='true'], [role='grid']",
          );
          if (field && !field.contains(document.activeElement)) {
            field.focus();
          }
          setContextMenu({ x: event.clientX, y: event.clientY });
        }}
      >
        {find && (
          <FindBar
            getTarget={getFindTarget}
            targetKey={`${doc.key}:${isRawShown ? "raw" : `rendered:${markdownRenders}:${tableFilterChanges}`}`}
            content={doc.content}
            canReplace={!doc.isReadOnly}
            mode={find.mode}
            focusRequest={find.focusRequest}
            onClose={onFindClose}
          />
        )}
        {isRawShown ? (
          <RawEditor
            ref={rawFindTargetRef}
            documentKey={doc.key}
            content={doc.content}
            fileName={doc.name}
            readOnly={doc.isReadOnly}
            onChange={handleChange}
            onCursorChange={(cursor) => onCursorChange(doc.key, cursor)}
            onVimModeChange={(mode) => onVimModeChange(doc.key, mode)}
            stateCache={rawEditorStates}
            options={editorSettings}
            reservedShortcuts={reservedShortcuts}
            pendingJump={pendingJump}
            onJumpApplied={onJumpApplied}
          />
        ) : (
          <div ref={renderedViewRef} className="h-full">
            {enriched === "markdown" ? (
              // The editor owns its document once mounted, so each tab, and each reload from disk, gets its own instance.
              <MarkdownEditor
                key={`${doc.key}:${doc.revision}`}
                content={doc.content}
                onChange={handleChange}
                onReady={() => setMarkdownRenders((count) => count + 1)}
                loadImage={loadImage}
                showFrontMatter={showFrontMatter}
                onEditRaw={onEditRaw}
                copyText={copyText}
                onAddImage={onAddImage}
                propertiesShownAsText={shownAsTextOf(propertiesShownAsText, doc.key)}
                textEditorRef={renderedEditorRef}
                documentPath={doc.path}
                onOpenLink={onOpenLink}
                pendingHeading={pendingHeading}
                onHeadingApplied={onHeadingApplied}
              />
            ) : (
              // One table per tab: a row drag lands its move after the row slides into place, and a table
              // shared between tabs would make that move in whichever tab shows by then.
              <CsvTableEditor
                key={doc.key}
                content={doc.content}
                onChange={handleChange}
                findTargetRef={tableFindTargetRef}
                clipboardMenuItems={tableClipboardMenuItems}
                store={tableStore}
                storeKey={tableKey(doc.folderId, doc.path)}
                session={tableSessionOf(tableSessions, doc.key)}
                onStatusChange={onTableStatusChange}
                onShownRowsChange={handleTableShownRowsChange}
              />
            )}
          </div>
        )}
      </div>
      {contextMenu && (
        <Menu
          label={t("editor.actions")}
          items={contextMenuItems}
          x={contextMenu.x}
          y={contextMenu.y}
          onClose={() => setContextMenu(null)}
        />
      )}
    </main>
  );
}

/** What a tab keeps of its table, created the first time the tab asks for it. */
function tableSessionOf(byTab: Map<string, TableSession> | undefined, key: string): TableSession | undefined {
  if (!byTab) {
    return undefined;
  }
  let session = byTab.get(key);
  if (!session) {
    session = {};
    byTab.set(key, session);
  }
  return session;
}

/** The set of properties a tab shows as text, created the first time the tab asks for it. */
function shownAsTextOf(byTab: Map<string, Set<string>> | undefined, key: string): Set<string> | undefined {
  if (!byTab) {
    return undefined;
  }
  let keys = byTab.get(key);
  if (!keys) {
    keys = new Set();
    byTab.set(key, keys);
  }
  return keys;
}
