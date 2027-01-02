import { useId, useReducer, useRef, useState, type KeyboardEvent } from "react";

import {
  addListItem,
  addProperty,
  propertyKeyProblem,
  propertyType,
  readProperties,
  removeListItem,
  removeProperty,
  renameProperty,
  setPropertyValue,
  type Property,
  type PropertyKeyProblem,
} from "../../domain/properties";
import { splitFrontMatter } from "../../domain/search/front-matter";
import { t } from "../../i18n";
import { Menu } from "../menu/menu";

/** Space between the row's menu button and its menu, in pixels. */
const MENU_GAP_PX = 4;

interface FrontMatterPropertiesProps {
  /** The note's front matter as written, with the blank lines after it. */
  block: string;
  /** Called with the front matter after an edit: only the edited field's lines differ, or "" when it is removed. */
  onChange: (block: string) => void;
  /** Switches the tab to the raw view, offered for front matter that can't be edited here. */
  onEditRaw?: () => void;
  /**
   * The keys of the fields shown as their text by **Edit as Text**, kept by the owner of the note
   * so they stay text until it is closed. Without it, they stay text while the table is shown.
   */
  shownAsText?: Set<string>;
}

/**
 * A note's front matter as a table of its properties, each name edited in place, and each value
 * as a checkbox, a date field, chips, or as written, by its type. Front matter that isn't flat shows as written, read-only, with a way to the raw view.
 *
 * @param props - The front matter and what to do with an edit.
 * @returns Properties element.
 */
export function FrontMatterProperties({ block, onChange, onEditRaw, shownAsText }: FrontMatterPropertiesProps) {
  // The key of a property just added, whose value takes focus once its row shows.
  const [addedKey, setAddedKey] = useState<string | null>(null);
  const [ownShownAsText] = useState(() => new Set<string>());
  const textKeys = shownAsText ?? ownShownAsText;
  // The set is changed in place, since its owner keeps it across mounts; this shows the change.
  const [, showTextKeys] = useReducer((count: number) => count + 1, 0);
  const split = splitFrontMatter(block);
  const isWhole = isWholeBlock(block);
  const properties = isWhole ? readProperties(block) : null;

  const change = (next: string) => {
    if (next !== block) {
      onChange(next);
    }
  };

  return (
    <section
      aria-label={t("markdown.properties")}
      className="border-line mx-auto mb-8 max-w-[700px] border-b pb-4 text-[13px] leading-5"
    >
      {properties ? (
        <table className="w-full table-fixed border-collapse">
          <thead data-find-skip>
            <tr className="text-text-muted text-left">
              <th scope="col" className="w-[30%] px-2 pb-1 font-normal">
                {t("markdown.property")}
              </th>
              <th scope="col" className="px-2 pb-1 font-normal">
                {t("markdown.value")}
              </th>
              <th aria-hidden="true" className="w-14" />
            </tr>
          </thead>
          <tbody>
            {properties.map((property, index) => (
              // By position, so a renamed field keeps its row and its focus.
              <PropertyRow
                key={index}
                block={block}
                property={property}
                focusValue={property.key === addedKey}
                isShownAsText={textKeys.has(property.key)}
                onShowAsText={() => {
                  textKeys.add(property.key);
                  showTextKeys();
                }}
                onRename={(newKey) => {
                  if (textKeys.delete(property.key)) {
                    textKeys.add(newKey);
                  }
                }}
                onRemove={() => textKeys.delete(property.key)}
                onChange={change}
              />
            ))}
            <AddPropertyRow
              block={block}
              onAdd={(key) => {
                setAddedKey(key);
                change(addProperty(block, key));
              }}
            />
          </tbody>
        </table>
      ) : (
        <>
          <pre className="text-text-muted font-mono break-words whitespace-pre-wrap">
            {isWhole && split ? split.source : block.trimEnd()}
          </pre>
          {onEditRaw && (
            <button
              type="button"
              onClick={onEditRaw}
              className="text-text-muted hover:bg-hover hover:text-text mt-2 flex h-8 items-center gap-2 rounded-md px-3 text-[13px] transition-colors duration-100"
            >
              <i className="ic-code" aria-hidden="true" />
              {t("markdown.editInRaw")}
            </button>
          )}
        </>
      )}
    </section>
  );
}

// An edit can leave a line that closes the block early; what follows it is then no field.
function isWholeBlock(block: string): boolean {
  return splitFrontMatter(block)?.block === block;
}

/** Whether front matter still shows as the table, rather than as written. */
function isEditableBlock(block: string): boolean {
  return isWholeBlock(block) && readProperties(block) !== null;
}

const PROBLEM_HINTS = {
  empty: () => t("markdown.propertyEmpty"),
  colon: () => t("markdown.propertyColon"),
  taken: (key: string) => t("markdown.propertyTaken", { key }),
} satisfies Record<PropertyKeyProblem, (key: string) => string>;

/** A field's name being typed: what is typed, and why it can't be used, once that is checked. */
function useKeyDraft() {
  const [draft, setDraft] = useState<string | null>(null);
  const [problem, setProblem] = useState<PropertyKeyProblem | null>(null);
  const hintId = useId();
  const reset = () => {
    setDraft(null);
    setProblem(null);
  };
  const hint = problem && draft !== null ? PROBLEM_HINTS[problem](draft.trim()) : null;
  return { draft, setDraft, problem, setProblem, reset, hint, hintId };
}

/** Keys shared by the fields: Escape puts the field back, without other Escape handlers acting on it. */
function handleEscape(event: KeyboardEvent, reset: () => void): boolean {
  if (event.key !== "Escape") {
    return false;
  }
  event.preventDefault();
  event.stopPropagation();
  reset();
  return true;
}

function KeyHint({ id, text }: { id: string; text: string | null }) {
  return text ? (
    <p id={id} role="alert" data-find-skip className="text-destructive px-2 pt-0.5 text-xs leading-[18px]">
      {text}
    </p>
  ) : null;
}

interface PropertyRowProps {
  block: string;
  property: Property;
  /** Whether the value takes focus as the row shows. */
  focusValue: boolean;
  /** Whether **Edit as Text** shows the value as its text, whatever its type. */
  isShownAsText: boolean;
  onShowAsText: () => void;
  /** Called with the field's new key before the renamed front matter is passed on. */
  onRename: (newKey: string) => void;
  /** Called before the front matter without the field is passed on. */
  onRemove: () => void;
  onChange: (block: string) => void;
}

function PropertyRow({
  block,
  property,
  focusValue,
  isShownAsText,
  onShowAsText,
  onRename,
  onRemove,
  onChange,
}: PropertyRowProps) {
  const name = useKeyDraft();
  // What the value field shows while it is typed in, which can hold a trailing space the note doesn't.
  const [valueDraft, setValueDraft] = useState<string | null>(null);
  // The front matter as it was when the value field took focus, which Escape puts back.
  const blockAtFocusRef = useRef<string | null>(null);
  // Whether the value field took focus as a field of several lines. It stays one until it loses
  // focus, so clearing its value to retype it doesn't swap it for a one-line field mid-edit.
  const [isMultilineAtFocus, setIsMultilineAtFocus] = useState(false);
  // Whether the value field took focus as text. It stays text until it loses focus, so a value
  // typed into the shape of a type, such as `true`, doesn't swap the field for another mid-edit.
  const [isTextAtFocus, setIsTextAtFocus] = useState(false);
  // Whether Edit as Text was just chosen, so the field it shows takes focus.
  const [focusText, setFocusText] = useState(false);
  const value = valueDraft ?? property.value;
  const isMultiline = isMultilineAtFocus || property.isMultiline || value.includes("\n");
  const type = isShownAsText || isTextAtFocus ? null : propertyType(property);

  const commitKey = () => {
    if (name.draft === null) {
      return;
    }
    const problem = propertyKeyProblem(block, name.draft, property.key);
    if (problem) {
      name.setProblem(problem);
      return;
    }
    name.reset();
    onRename(name.draft.trim());
    onChange(renameProperty(block, property.key, name.draft));
  };

  // A value is written as it is typed, so closing or leaving the note never loses it; one that
  // would make the front matter unreadable waits for the field to lose focus, since the table
  // would otherwise give way to the block as written mid-word.
  // Each write starts from the front matter as it was when the field took focus, so a value
  // cleared on the way to a new one doesn't lose the spacing its line was written with.
  const withValue = (text: string) => setPropertyValue(blockAtFocusRef.current ?? block, property.key, text);

  const typeValue = (text: string) => {
    setValueDraft(text);
    const next = withValue(text);
    if (isEditableBlock(next)) {
      onChange(next);
    }
  };

  const commitValue = () => {
    if (valueDraft === null) {
      return;
    }
    setValueDraft(null);
    onChange(withValue(valueDraft));
  };

  const revertValue = () => {
    setValueDraft(null);
    if (blockAtFocusRef.current !== null) {
      onChange(blockAtFocusRef.current);
    }
  };

  const valueProps = {
    value,
    autoFocus: focusValue || focusText,
    spellCheck: false,
    "aria-label": t("markdown.propertyValue", { key: property.key }),
    className: "ipt ghost edgeless inline-field w-full",
    onFocus: () => {
      blockAtFocusRef.current = block;
      setIsMultilineAtFocus(isMultiline);
      setIsTextAtFocus(true);
    },
    onBlur: () => {
      commitValue();
      blockAtFocusRef.current = null;
      setIsMultilineAtFocus(false);
      setIsTextAtFocus(false);
      setFocusText(false);
    },
  };

  return (
    <tr className="align-top">
      <td>
        <input
          type="text"
          value={name.draft ?? property.key}
          spellCheck={false}
          autoComplete="off"
          aria-label={t("markdown.propertyName", { key: property.key })}
          aria-invalid={name.problem !== null}
          aria-describedby={name.hint ? name.hintId : undefined}
          className="ipt ghost edgeless inline-field text-text-muted w-full"
          onChange={(event) => {
            name.setDraft(event.target.value);
            name.setProblem(null);
          }}
          onKeyDown={(event) => {
            if (!handleEscape(event, name.reset) && event.key === "Enter") {
              event.preventDefault();
              commitKey();
            }
          }}
          onBlur={commitKey}
        />
        <KeyHint id={name.hintId} text={name.hint} />
      </td>
      <td>
        {type?.kind === "boolean" ? (
          <span className="flex h-8 items-center px-2">
            <input
              type="checkbox"
              checked={type.value}
              aria-label={t("markdown.propertyValue", { key: property.key })}
              className="checkbox"
              onChange={(event) => onChange(setPropertyValue(block, property.key, String(event.target.checked)))}
            />
          </span>
        ) : type?.kind === "date" ? (
          <input
            type="date"
            value={type.value}
            aria-label={t("markdown.propertyValue", { key: property.key })}
            className="ipt ghost edgeless inline-field w-full"
            onChange={(event) => {
              // A date field holds "" while its date is cleared or half typed; the note keeps its date.
              if (event.target.value !== "") {
                onChange(setPropertyValue(block, property.key, event.target.value));
              }
            }}
          />
        ) : type?.kind === "list" ? (
          <ListField block={block} propertyKey={property.key} items={type.items} onChange={onChange} />
        ) : isMultiline ? (
          <textarea
            {...valueProps}
            rows={value.split("\n").length}
            className={`${valueProps.className} resize-none`}
            onChange={(event) => typeValue(event.target.value)}
            onKeyDown={(event) => {
              if (!handleEscape(event, revertValue) && event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
                event.preventDefault();
                commitValue();
              }
            }}
          />
        ) : (
          <input
            {...valueProps}
            type="text"
            autoComplete="off"
            onChange={(event) => typeValue(event.target.value)}
            onKeyDown={(event) => {
              if (!handleEscape(event, revertValue) && event.key === "Enter") {
                event.preventDefault();
                commitValue();
              }
            }}
          />
        )}
      </td>
      <td>
        <span className="mt-0.5 flex justify-end gap-0.5">
          {type && type.kind !== "text" && (
            <RowMenu
              propertyKey={property.key}
              onEditAsText={() => {
                setFocusText(true);
                onShowAsText();
              }}
            />
          )}
          <button
            type="button"
            onClick={() => {
              onRemove();
              onChange(removeProperty(block, property.key));
            }}
            aria-label={t("markdown.removeProperty", { key: property.key })}
            title={t("markdown.removeProperty", { key: property.key })}
            className="icon-button text-text-muted size-6 text-[15px]"
          >
            <i className="ic-x" aria-hidden="true" />
          </button>
        </span>
      </td>
    </tr>
  );
}

interface ListFieldProps {
  block: string;
  propertyKey: string;
  items: readonly string[];
  onChange: (block: string) => void;
}

/** A list's items as chips, each with a remove button, and a field that adds one on Enter or a comma. */
function ListField({ block, propertyKey, items, onChange }: ListFieldProps) {
  const [draft, setDraft] = useState("");

  const add = (texts: readonly string[]) => {
    let next = block;
    for (const text of texts) {
      const item = text.trim();
      if (item !== "") {
        next = addListItem(next, propertyKey, item);
      }
    }
    if (next !== block) {
      onChange(next);
    }
  };

  return (
    <fieldset
      aria-label={t("markdown.propertyValue", { key: propertyKey })}
      className="m-0 flex min-h-8 min-w-0 flex-wrap items-center gap-1 border-0 p-0 pl-2"
    >
      {items.map((item, index) => (
        // By position, since a list can hold the same item twice.
        <span key={index} className="badge flex h-5 items-center gap-0.5 rounded pr-0.5 pl-1.5 text-[11px] leading-5">
          <span className="min-w-0 break-all">{item}</span>
          <button
            type="button"
            onClick={() => onChange(removeListItem(block, propertyKey, index))}
            aria-label={t("markdown.removeListItem", {
              item,
              key: propertyKey,
            })}
            title={t("markdown.removeListItem", { item, key: propertyKey })}
            className="icon-button size-4 flex-none rounded text-[11px]"
          >
            <i className="ic-x" aria-hidden="true" />
          </button>
        </span>
      ))}
      <input
        type="text"
        value={draft}
        spellCheck={false}
        autoComplete="off"
        aria-label={t("markdown.addListItem", { key: propertyKey })}
        className="ipt ghost edgeless inline-field min-w-20 flex-1"
        onChange={(event) => {
          // A pasted comma adds the items before it, as a typed one does.
          const parts = event.target.value.split(",");
          add(parts.slice(0, -1));
          setDraft(parts.at(-1)!);
        }}
        onKeyDown={(event) => {
          if (handleEscape(event, () => setDraft(""))) {
            return;
          }
          if (event.key === "Enter" || event.key === ",") {
            event.preventDefault();
            add([draft]);
            setDraft("");
          }
        }}
      />
    </fieldset>
  );
}

/** The row's menu button, which offers Edit as Text for a typed field. */
function RowMenu({ propertyKey, onEditAsText }: { propertyKey: string; onEditAsText: () => void }) {
  const [button, setButton] = useState<HTMLButtonElement | null>(null);
  const [anchor, setAnchor] = useState<{ x: number; y: number } | null>(null);
  const label = t("markdown.propertyOptions", { key: propertyKey });

  const toggle = () => {
    if (anchor || !button) {
      setAnchor(null);
      return;
    }
    const rect = button.getBoundingClientRect();
    setAnchor({ x: rect.left, y: rect.bottom + MENU_GAP_PX });
  };

  return (
    <>
      <button
        ref={setButton}
        type="button"
        onClick={toggle}
        aria-label={label}
        title={label}
        aria-haspopup="menu"
        aria-expanded={anchor !== null}
        className="icon-button text-text-muted size-6 text-[15px]"
      >
        <i className="ic-ellipsis" aria-hidden="true" />
      </button>
      {anchor && (
        <Menu
          label={label}
          items={[{ label: t("markdown.editAsText"), onSelect: onEditAsText }]}
          x={anchor.x}
          y={anchor.y}
          onClose={() => setAnchor(null)}
          returnFocusTo={button}
          ignorePointerDownIn={button}
        />
      )}
    </>
  );
}

function AddPropertyRow({ block, onAdd }: { block: string; onAdd: (key: string) => void }) {
  const name = useKeyDraft();

  const commit = (isLeaving: boolean) => {
    if (name.draft === null || (isLeaving && name.draft.trim() === "")) {
      name.reset();
      return;
    }
    const problem = propertyKeyProblem(block, name.draft);
    if (problem) {
      name.setProblem(problem);
      return;
    }
    name.reset();
    onAdd(name.draft.trim());
  };

  return (
    <tr>
      <td>
        <input
          type="text"
          value={name.draft ?? ""}
          spellCheck={false}
          autoComplete="off"
          placeholder={t("markdown.addProperty")}
          aria-label={t("markdown.addProperty")}
          aria-invalid={name.problem !== null}
          aria-describedby={name.hint ? name.hintId : undefined}
          className="ipt ghost edgeless inline-field w-full"
          onChange={(event) => {
            name.setDraft(event.target.value);
            name.setProblem(null);
          }}
          onKeyDown={(event) => {
            if (!handleEscape(event, name.reset) && event.key === "Enter") {
              event.preventDefault();
              commit(false);
            }
          }}
          onBlur={() => commit(true)}
        />
        <KeyHint id={name.hintId} text={name.hint} />
      </td>
      <td colSpan={2} aria-hidden="true" />
    </tr>
  );
}
