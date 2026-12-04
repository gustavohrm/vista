import { useEffect, useId, useRef, useState, type FocusEvent, type KeyboardEvent as ReactKeyboardEvent } from "react";

import {
  categoryLabel,
  changeShortcuts,
  COMMAND_CATEGORIES,
  formatShortcut,
  isRebindable,
  sameKeys,
  shortcutOwner,
  type Command,
  type StoredShortcuts,
} from "../../commands";
import { editorShortcuts } from "../../commands/keymap";
import { normalizeShortcut, shortcutFromEvent, shortcutRefusal } from "../../commands/shortcuts";
import { t } from "../../i18n";
import { useToast } from "../feedback/toast";
import { Tooltip } from "../feedback/tooltip";
import { GroupHeading, SectionHeading, SettingsGroup, SettingsRow } from "./settings-parts";

interface ShortcutsSectionProps {
  /** Every command, with its keys resolved. */
  commands: readonly Command[];
  /** The host, which decides the keys the browser keeps. */
  platform: string;
  /** The user's choices as stored. */
  stored: StoredShortcuts;
  /** Stores new choices. */
  onChange: (shortcuts: Record<string, string[]>) => void;
}

/** A key that needs the user's word before it moves from one command to another. */
interface Conflict {
  /** The command the key goes to. */
  commandId: string;
  key: string;
  /** The command that has the key now. */
  owner: Command;
  /** Whether the key is being added, or restored by Reset to Default. */
  action: "add" | "reset";
}

/**
 * Every command by category, with its keys, which the user can add to, remove, and reset. Keys an
 * editor handles are shown but cannot be changed.
 *
 * @param props - The commands and the stored choices.
 * @returns Section content.
 */
export function ShortcutsSection({ commands, platform, stored, onChange }: ShortcutsSectionProps) {
  const idPrefix = useId();
  const toast = useToast();
  const [query, setQuery] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);
  const [recordingId, setRecordingId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [conflict, setConflict] = useState<Conflict | null>(null);

  const apply = (changes: Readonly<Record<string, readonly string[] | null>>) =>
    onChange(changeShortcuts(commands, stored, changes));

  const stopRecording = () => {
    setRecordingId(null);
    setMessage(null);
    setConflict(null);
  };

  const startRecording = (commandId: string) => {
    setRecordingId(commandId);
    setMessage(null);
    setConflict(null);
  };

  const handleRecordKeyDown = (command: Command, event: ReactKeyboardEvent<HTMLElement>) => {
    // Tab moves focus, which ends recording, so the keyboard never traps the user here.
    if (event.key === "Tab" && !event.ctrlKey && !event.metaKey && !event.altKey) {
      return;
    }
    // No key pressed here reaches the window's shortcuts, Settings' Escape, or the browser.
    event.preventDefault();
    event.stopPropagation();
    if (event.key === "Escape") {
      stopRecording();
      return;
    }
    const key = shortcutFromEvent(event.nativeEvent);
    if (key === null) {
      return;
    }
    setConflict(null);
    const refusal = refusalMessage(key, command, commands, platform);
    if (refusal) {
      setMessage(refusal);
      return;
    }
    const owner = shortcutOwner(commands, key);
    if (owner) {
      setMessage(null);
      setConflict({ commandId: command.id, key, owner, action: "add" });
      return;
    }
    apply({ [command.id]: [...(command.shortcuts ?? []), key] });
    stopRecording();
  };

  const replace = (target: Conflict) => {
    const receiver = commands.find((command) => command.id === target.commandId);
    const ownerKeys = (target.owner.shortcuts ?? []).filter((key) => key !== target.key);
    apply({
      [target.owner.id]: ownerKeys,
      [target.commandId]: target.action === "reset" ? null : [...(receiver?.shortcuts ?? []), target.key],
    });
    stopRecording();
  };

  const reset = (command: Command) => {
    const taken = (command.defaultShortcuts ?? [])
      .map((key) => ({ key, owner: shortcutOwner(commands, key) }))
      .find((entry) => entry.owner !== undefined && entry.owner.id !== command.id);
    if (taken?.owner) {
      setRecordingId(null);
      setMessage(null);
      setConflict({
        commandId: command.id,
        key: taken.key,
        owner: taken.owner,
        action: "reset",
      });
      return;
    }
    apply({ [command.id]: null });
  };

  const resetAll = async () => {
    const confirmed = await toast.confirm({
      message: t("settings.shortcuts.resetAllConfirm"),
      confirmLabel: t("settings.shortcuts.reset"),
    });
    if (confirmed) {
      stopRecording();
      onChange({});
    }
  };

  const search = query.trim().toLowerCase();
  const matches = (command: Command) =>
    search === "" ||
    command.label.toLowerCase().includes(search) ||
    [...(command.shortcuts ?? []), ...(command.shortcutHint ? [command.shortcutHint] : [])].some((key) =>
      formatShortcut(key).toLowerCase().includes(search),
    );
  const categories = COMMAND_CATEGORIES.map((category) => ({
    id: category,
    rows: commands.filter((command) => command.category === category && matches(command)),
  })).filter((category) => category.rows.length > 0);
  const hasChanges = Object.keys(stored).length > 0;

  return (
    <>
      <SectionHeading title={t("settings.shortcuts.title")} lead={t("settings.shortcuts.lead")} />
      {/* A search field by its look: the magnifier inside it, and a clear button once it holds text. */}
      <div className="relative">
        <i
          className="ic-search text-text-faint pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-sm"
          aria-hidden="true"
        />
        <input
          ref={searchRef}
          type="search"
          aria-label={t("settings.shortcuts.search")}
          placeholder={t("settings.shortcuts.search")}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            // Escape clears the search first; Settings closes on the next one, as with the workspace search.
            if (event.key === "Escape" && query !== "") {
              event.preventDefault();
              setQuery("");
            }
          }}
          className="ipt w-full pr-8 pl-8 text-[13px] [&::-webkit-search-cancel-button]:hidden"
        />
        {query !== "" && (
          <button
            type="button"
            onClick={() => {
              setQuery("");
              searchRef.current?.focus();
            }}
            aria-label={t("settings.shortcuts.clearSearch")}
            className="icon-button absolute top-1/2 right-1.5 size-6 -translate-y-1/2 rounded text-[15px]"
          >
            <i className="ic-x" aria-hidden="true" />
          </button>
        )}
      </div>
      {categories.length === 0 && (
        <p className="text-text-muted mt-6 text-[13px] leading-5">
          {t("settings.shortcuts.noResults", { query: query.trim() })}
        </p>
      )}
      {categories.map((category, index) => (
        <div key={category.id}>
          <GroupHeading id={`${idPrefix}-${index}`}>{categoryLabel(category.id)}</GroupHeading>
          <ul aria-labelledby={`${idPrefix}-${index}`} className="settings-group text-[13px]">
            {category.rows.map((command) => (
              <ShortcutRow
                key={command.id}
                command={command}
                isRecording={recordingId === command.id}
                message={recordingId === command.id ? message : null}
                conflict={conflict?.commandId === command.id ? conflict : null}
                onStartRecording={() => startRecording(command.id)}
                onStopRecording={stopRecording}
                onRecordKeyDown={(event) => handleRecordKeyDown(command, event)}
                onRemove={(key) =>
                  apply({
                    [command.id]: (command.shortcuts ?? []).filter((item) => item !== key),
                  })
                }
                onReset={() => reset(command)}
                onReplace={replace}
                onCancelConflict={(current) =>
                  current.action === "add" ? startRecording(current.commandId) : stopRecording()
                }
              />
            ))}
          </ul>
        </div>
      ))}
      {/* Last, apart from the commands, since it undoes every change on the page at once. */}
      <GroupHeading id={`${idPrefix}-reset`}>{t("settings.shortcuts.reset")}</GroupHeading>
      <SettingsGroup labelledBy={`${idPrefix}-reset`}>
        <SettingsRow label={t("settings.shortcuts.resetAll")} description={t("settings.shortcuts.resetAllDescription")}>
          <button
            type="button"
            onClick={() => void resetAll()}
            disabled={!hasChanges}
            className="btn sm destructive flex-none"
          >
            {t("settings.shortcuts.resetAllAction")}
          </button>
        </SettingsRow>
      </SettingsGroup>
    </>
  );
}

interface ShortcutRowProps {
  command: Command;
  isRecording: boolean;
  message: string | null;
  conflict: Conflict | null;
  onStartRecording: () => void;
  onStopRecording: () => void;
  onRecordKeyDown: (event: ReactKeyboardEvent<HTMLElement>) => void;
  onRemove: (key: string) => void;
  onReset: () => void;
  onReplace: (conflict: Conflict) => void;
  onCancelConflict: (conflict: Conflict) => void;
}

function ShortcutRow({
  command,
  isRecording,
  message,
  conflict,
  onStartRecording,
  onStopRecording,
  onRecordKeyDown,
  onRemove,
  onReset,
  onReplace,
  onCancelConflict,
}: ShortcutRowProps) {
  const descriptionId = useId();
  const rebindable = isRebindable(command);
  const keys = command.shortcuts ?? [];
  const defaults = command.defaultShortcuts ?? [];
  const isChanged = rebindable && !sameKeys(keys, defaults);
  const addRef = useRef<HTMLButtonElement>(null);
  const wasRecording = useRef(isRecording);

  // Recording ends by removing the cell, and removing a key removes its button, which would drop
  // focus to the page, where Escape no longer closes Settings. Focus goes to Add Shortcut instead,
  // unless the user already moved it elsewhere.
  const keepFocusInRow = () => {
    if (document.activeElement === null || document.activeElement === document.body) {
      addRef.current?.focus();
    }
  };
  useEffect(() => {
    if (wasRecording.current && !isRecording) {
      keepFocusInRow();
    }
    wasRecording.current = isRecording;
  }, [isRecording]);

  // Leaving the field, or its Cancel button, ends recording, unless focus stays in the row.
  const handleBlur = (event: FocusEvent<HTMLElement>) => {
    const row = event.currentTarget.closest("li");
    if (!(event.relatedTarget instanceof Node && row?.contains(event.relatedTarget))) {
      onStopRecording();
    }
  };

  const description = !rebindable
    ? t("settings.shortcuts.editorKey")
    : isChanged
      ? defaults[0] !== undefined
        ? t("settings.shortcuts.default", { key: formatShortcut(defaults[0]) })
        : t("settings.shortcuts.defaultNone")
      : null;

  // Under the name: what to do while recording, then why a key was refused or who has it, and
  // otherwise the default the keys differ from, or that the editor handles them.
  const hint = conflict ? (
    <span role="alert">
      {t("settings.shortcuts.inUse", {
        key: formatShortcut(conflict.key),
        command: conflict.owner.label,
      })}
    </span>
  ) : message ? (
    <span role="alert">{message}</span>
  ) : isRecording ? (
    t("settings.shortcuts.recording")
  ) : (
    description
  );
  const isActive = isRecording || conflict !== null;

  return (
    <li
      data-recording={isActive ? "" : undefined}
      className={`group/row flex min-h-11 flex-wrap items-center gap-x-3 gap-y-2 px-3.5 py-2 first:rounded-t-[10px] last:rounded-b-[10px] ${isActive ? "bg-selected" : rebindable ? "hover:bg-hover" : ""}`}
    >
      <div className="min-w-40 flex-1">
        <div className="text-text leading-5">{command.label}</div>
        {hint && (
          <div id={descriptionId} className="text-text-muted text-xs leading-[18px]">
            {hint}
          </div>
        )}
      </div>
      <div className="ml-auto flex flex-none flex-wrap items-center justify-end gap-2">
        {isRecording ? (
          // oxlint-disable-next-line jsx-a11y/no-static-element-interactions -- a key-capture field; no native element records a key press
          <span
            ref={(element) => element?.focus()}
            // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- an input would type the key's character and open the IME; this field only records a key press
            role="textbox"
            tabIndex={0}
            aria-label={t("settings.shortcuts.recordFor", {
              command: command.label,
            })}
            aria-describedby={descriptionId}
            onKeyDown={onRecordKeyDown}
            onBlur={handleBlur}
            // A key cap inside sits 3px from every edge, and the corners follow the cap's, 3px out.
            className={`border-action bg-frame text-text-muted ring-action/15 inline-flex h-7 min-w-44 items-center rounded-[7px] border text-xs leading-5 ring-3 outline-none ${conflict ? "px-[3px]" : "px-2.5"}`}
          >
            {conflict ? (
              <kbd className="shortcut-key">{formatShortcut(conflict.key)}</kbd>
            ) : (
              t("settings.shortcuts.press")
            )}
          </span>
        ) : (
          <>
            {/* Add Shortcut and Reset to Default sit before the keys, so the keys end every row at the
                same edge and no row keeps an empty space for buttons it does not show. */}
            {!conflict && (isChanged || rebindable) && (
              // The buttons draw out 4px past their glyphs on each side; pulling them in by that much
              // makes the space between glyphs and caps the same 8px as between two caps.
              <div className="flex flex-none items-center gap-2">
                {isChanged && (
                  <Tooltip text={t("settings.shortcuts.resetOne")} position="bottom" className="flex flex-none">
                    {(bubbleId) => (
                      <button
                        type="button"
                        onClick={onReset}
                        aria-label={t("settings.shortcuts.resetFor", {
                          command: command.label,
                        })}
                        aria-describedby={bubbleId}
                        className={`icon-button -mx-1 size-6 text-[15px] ${REVEAL_ON_ROW_CLASS}`}
                      >
                        <i className="ic-rotate-ccw" aria-hidden="true" />
                      </button>
                    )}
                  </Tooltip>
                )}
                <Tooltip text={t("settings.shortcuts.add")} position="bottom" className="flex flex-none">
                  {(bubbleId) => (
                    <button
                      ref={addRef}
                      type="button"
                      onClick={onStartRecording}
                      aria-label={t("settings.shortcuts.addFor", {
                        command: command.label,
                      })}
                      aria-describedby={bubbleId}
                      className={`icon-button -mx-1 size-6 text-[15px] ${REVEAL_ON_ROW_CLASS}`}
                    >
                      <i className="ic-plus" aria-hidden="true" />
                    </button>
                  )}
                </Tooltip>
              </div>
            )}
            <div className="flex flex-wrap items-center justify-end gap-2">
              {!rebindable && command.shortcutHint && (
                <kbd className="shortcut-key">{formatShortcut(command.shortcutHint)}</kbd>
              )}
              {rebindable && keys.length === 0 && (
                <span className="text-text-faint">{t("settings.shortcuts.none")}</span>
              )}
              {rebindable &&
                keys.map((key) => (
                  // Remove takes the key's place inside the cap while the pointer is on it, so it reads
                  // as belonging to that key and nothing beside it moves. A touch screen has no pointer to rest, so there
                  // it sits after the key instead, always shown.
                  <span
                    key={key}
                    className="shortcut-key group/key pointer-coarse:hover:text-text-muted relative hover:text-transparent has-focus-visible:text-transparent pointer-coarse:gap-1 pointer-coarse:pr-1"
                  >
                    <kbd className="contents [font:inherit]">{formatShortcut(key)}</kbd>
                    <button
                      type="button"
                      onClick={() => {
                        onRemove(key);
                        requestAnimationFrame(keepFocusInRow);
                      }}
                      aria-label={t("settings.shortcuts.remove", {
                        key: formatShortcut(key),
                      })}
                      className="text-text-strong pointer-coarse:text-text-faint absolute inset-0 flex cursor-pointer items-center justify-center rounded-[inherit] text-xs opacity-0 outline-none group-hover/key:opacity-100 focus-visible:opacity-100 focus-visible:ring-1 focus-visible:ring-[var(--focus-ring)] pointer-coarse:static pointer-coarse:size-3.5 pointer-coarse:text-[10px] pointer-coarse:opacity-100"
                    >
                      <i className="ic-x" aria-hidden="true" />
                    </button>
                  </span>
                ))}
            </div>
          </>
        )}
        {isRecording && !conflict && (
          <Tooltip text={t("common.cancel")} position="bottom" className="flex flex-none">
            {(bubbleId) => (
              <button
                type="button"
                onClick={onStopRecording}
                onBlur={handleBlur}
                aria-label={t("common.cancel")}
                aria-describedby={bubbleId}
                className="icon-button size-6 text-[15px]"
              >
                <i className="ic-x" aria-hidden="true" />
              </button>
            )}
          </Tooltip>
        )}
        {conflict && (
          <>
            <button type="button" onClick={() => onReplace(conflict)} className="btn sm primary">
              {t("settings.shortcuts.replace")}
            </button>
            <button type="button" onClick={() => onCancelConflict(conflict)} className="btn sm">
              {t("common.cancel")}
            </button>
          </>
        )}
      </div>
    </li>
  );
}

/** Shown while the pointer rests on the row or focus is in it, and always on a touch screen. */
const REVEAL_ON_ROW_CLASS =
  "opacity-0 group-focus-within/row:opacity-100 group-hover/row:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100";

/** Says why a key cannot be added to a command, or returns null when it can. */
function refusalMessage(key: string, command: Command, commands: readonly Command[], platform: string): string | null {
  const shown = formatShortcut(key);
  if (command.shortcuts?.includes(normalizeShortcut(key))) {
    return t("settings.shortcuts.refused.already", {
      command: command.label,
      key: shown,
    });
  }
  switch (shortcutRefusal(key, platform, editorShortcuts(commands))) {
    case "no-modifier":
      return t("settings.shortcuts.refused.noModifier", { key: shown });
    case "alt-graph":
      return t("settings.shortcuts.refused.altGraph", { key: shown });
    case "host":
      return t("settings.shortcuts.refused.host", { key: shown });
    case "editor": {
      const editorCommand = commands.find(
        (other) => other.shortcutHint && normalizeShortcut(other.shortcutHint) === normalizeShortcut(key),
      );
      return t("settings.shortcuts.refused.editor", {
        key: shown,
        command: editorCommand?.label ?? "",
      });
    }
    case null:
      return null;
  }
}
