import { useId, useRef, useState, type KeyboardEvent } from "react";

import {
  addProperty,
  propertyKeyProblem,
  readProperties,
  removeProperty,
  renameProperty,
  setPropertyValue,
  type Property,
  type PropertyKeyProblem,
} from "../../domain/properties";
import { splitFrontMatter } from "../../domain/search/front-matter";
import { t } from "../../i18n";

interface FrontMatterPropertiesProps {
  /** The note's front matter as written, with the blank lines after it. */
  block: string;
  /** Called with the front matter after an edit: only the edited field's lines differ, or "" when it is removed. */
  onChange: (block: string) => void;
  /** Switches the tab to the raw view, offered for front matter that can't be edited here. */
  onEditRaw?: () => void;
}

/**
 * A note's front matter as a table of its properties, each name and value edited in place as
 * written. Front matter that isn't flat shows as written, read-only, with a way to the raw view.
 *
 * @param props - The front matter and what to do with an edit.
 * @returns Properties element.
 */
export function FrontMatterProperties({ block, onChange, onEditRaw }: FrontMatterPropertiesProps) {
  // The key of a property just added, whose value takes focus once its row shows.
  const [addedKey, setAddedKey] = useState<string | null>(null);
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
              <th aria-hidden="true" className="w-8" />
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
  onChange: (block: string) => void;
}

function PropertyRow({ block, property, focusValue, onChange }: PropertyRowProps) {
  const name = useKeyDraft();
  // What the value field shows while it is typed in, which can hold a trailing space the note doesn't.
  const [valueDraft, setValueDraft] = useState<string | null>(null);
  // The front matter as it was when the value field took focus, which Escape puts back.
  const blockAtFocusRef = useRef<string | null>(null);
  // Whether the value field took focus as a field of several lines. It stays one until it loses
  // focus, so clearing its value to retype it doesn't swap it for a one-line field mid-edit.
  const [isMultilineAtFocus, setIsMultilineAtFocus] = useState(false);
  const value = valueDraft ?? property.value;
  const isMultiline = isMultilineAtFocus || property.isMultiline || value.includes("\n");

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
    autoFocus: focusValue,
    spellCheck: false,
    "aria-label": t("markdown.propertyValue", { key: property.key }),
    className: "ipt ghost edgeless inline-field w-full",
    onFocus: () => {
      blockAtFocusRef.current = block;
      setIsMultilineAtFocus(isMultiline);
    },
    onBlur: () => {
      commitValue();
      blockAtFocusRef.current = null;
      setIsMultilineAtFocus(false);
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
        {isMultiline ? (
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
        <button
          type="button"
          onClick={() => onChange(removeProperty(block, property.key))}
          aria-label={t("markdown.removeProperty", { key: property.key })}
          title={t("markdown.removeProperty", { key: property.key })}
          className="icon-button text-text-muted mx-auto mt-0.5 size-6 text-[15px]"
        >
          <i className="ic-x" aria-hidden="true" />
        </button>
      </td>
    </tr>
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
