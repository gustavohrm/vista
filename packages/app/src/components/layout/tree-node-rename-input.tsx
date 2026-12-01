import { useEffect, useId, useRef, useState, type ReactNode } from "react";

import { validateEntryName } from "../../domain/path-validation";
import { t } from "../../i18n";

/** Horizontal distance between nested tree levels, in pixels. */
export const TREE_INDENT_PX = 16;
/** Space between the sidebar edge and the first level's icon, in pixels. */
export const TREE_ROW_INSET_PX = 8;
/** Width of a tree row's icon, in pixels. An indent guide runs under the middle of its folder's icon. */
export const TREE_ICON_PX = 14;

interface TreeEntryNameInputProps {
  /** Indentation depth, matching the tree row it replaces or is inserted alongside. */
  level: number;
  /** Starting value: the current name when renaming, or empty when creating a new entry. */
  initialValue: string;
  /** Icon element shown beside the input, matching the row's file or folder icon. */
  icon: ReactNode;
  /** What follows the name in the row it stands in for, such as a folder's chevron, so nothing moves. */
  trailing?: ReactNode;
  /** Extra classes for the row, such as the active file's weight, so the name keeps its look. */
  className?: string;
  /** Existing sibling names in the same parent directory, excluding this entry's own current name. */
  siblingNames: readonly string[];
  /** Called with the trimmed, validated name when the user commits a changed name. */
  onCommit: (name: string) => void;
  /** Called when the user leaves without a change to make: Escape, an unchanged name, or a click elsewhere. */
  onCancel: () => void;
}

/**
 * The name of a tree row made editable, for renaming an entry or naming a new one. The text sits
 * exactly where the row's name does, at the same size, so the row turns into a field without moving,
 * and a validation error floats below it rather than pushing the rows down.
 *
 * Enter commits a changed, valid name and shows why an invalid one is refused. Escape cancels, and so
 * does Enter on an unchanged name, since there is nothing to rename. Leaving the field commits a
 * changed, valid name and otherwise cancels without an error, since the user has moved on.
 *
 * @param props - TreeEntryNameInput properties.
 * @returns Inline name field element.
 */
export function TreeEntryNameInput({
  level,
  initialValue,
  icon,
  trailing,
  className = "",
  siblingNames,
  onCommit,
  onCancel,
}: TreeEntryNameInputProps) {
  const [value, setValue] = useState(initialValue);
  const [error, setError] = useState<string | null>(null);
  const errorId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const isDoneRef = useRef(false);

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  const finish = (done: () => void) => {
    isDoneRef.current = true;
    done();
  };

  /** Commits on Enter, or on leaving the field when `isLeaving`, which never shows an error. */
  const submit = (isLeaving: boolean) => {
    if (isDoneRef.current) {
      return;
    }
    const trimmed = value.trim();
    if (trimmed === initialValue) {
      finish(onCancel);
      return;
    }
    const validationError = validateEntryName(trimmed, siblingNames);
    if (validationError === null) {
      finish(() => onCommit(trimmed));
    } else if (isLeaving) {
      finish(onCancel);
    } else {
      setError(validationError);
    }
  };

  return (
    <div
      className={`bg-hover relative flex h-7 w-full items-center gap-2 rounded-md pr-2 text-[13px] ring-1 ring-inset ${
        error ? "ring-destructive" : "ring-line-strong"
      } ${className}`}
      style={{ paddingLeft: level * TREE_INDENT_PX + TREE_ROW_INSET_PX }}
    >
      {icon}
      <input
        ref={inputRef}
        type="text"
        value={value}
        spellCheck={false}
        autoComplete="off"
        onChange={(event) => {
          setValue(event.target.value);
          setError(null);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            submit(false);
          } else if (event.key === "Escape") {
            event.preventDefault();
            // Settings and other Escape handlers above must not also act on this one.
            event.stopPropagation();
            finish(onCancel);
          }
        }}
        onBlur={() => submit(true)}
        aria-label={t("rename.entryName")}
        aria-invalid={error !== null}
        aria-describedby={error !== null ? errorId : undefined}
        className="h-full min-w-0 flex-1 appearance-none border-0 bg-transparent p-0 text-[13px] text-inherit outline-none"
      />
      {trailing}
      {error && (
        <span
          id={errorId}
          role="alert"
          className="bg-pop border-destructive text-destructive shadow-float absolute top-full right-0 left-0 z-20 mt-1 rounded-md border px-2 py-1 text-xs leading-[18px]"
        >
          {error}
        </span>
      )}
    </div>
  );
}
