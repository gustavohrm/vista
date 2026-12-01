import { Fragment, useEffect, useId, useRef, type MouseEvent, type SyntheticEvent } from "react";

import { CHANGELOG_HEADINGS, type ChangelogEntry, inlineParts, isIsoDate } from "../../domain/changelog";
import { i18n, t } from "../../i18n";

/** Each Keep a Changelog heading in the interface language; the pages keep them in English. */
const HEADING_NAMES: Record<(typeof CHANGELOG_HEADINGS)[number], () => string> = {
  Added: () => t("changelog.sections.added"),
  Changed: () => t("changelog.sections.changed"),
  Deprecated: () => t("changelog.sections.deprecated"),
  Removed: () => t("changelog.sections.removed"),
  Fixed: () => t("changelog.sections.fixed"),
  Security: () => t("changelog.sections.security"),
};

/**
 * An entry's heading as the interface shows it: a Keep a Changelog heading in the interface language, and any
 * other heading as written.
 *
 * @param heading - The heading as the page writes it, such as `Fixed`.
 * @returns The heading to show.
 */
function headingName(heading: string): string {
  return (CHANGELOG_HEADINGS as readonly string[]).includes(heading)
    ? HEADING_NAMES[heading as (typeof CHANGELOG_HEADINGS)[number]]()
    : heading;
}

/**
 * A release date as the interface language writes it, such as "November 13, 2026". The date names a day, not a
 * moment, so it is read and written in UTC and never shifts by a day with the reader's time zone.
 *
 * @param date - The date as `YYYY-MM-DD`.
 * @returns The formatted date, or the input as written when it is not a date.
 */
export function formatReleaseDate(date: string): string {
  return isIsoDate(date)
    ? i18n.formatDate(new Date(`${date}T00:00:00Z`), {
        dateStyle: "long",
        timeZone: "UTC",
      })
    : date;
}

interface WhatsNewDialogProps {
  entry: ChangelogEntry;
  /** Closes the dialog. Escape, a click on the backdrop, and the close button all call it. */
  onClose: () => void;
  /** The page listing every version, linked below the entry when given. */
  allVersionsHref?: string;
  /** Opens a link through the host; without it, a link opens in a new browser tab. */
  onOpenLink?: (url: string) => Promise<void>;
}

/**
 * Modal showing one version's changelog entry: its date and summary, then each heading with its changes.
 * The close button is an icon beside the title, so the entry has the room a footer row would take. Renders a native `<dialog>` opened with `showModal()`, like the unsaved-changes dialog. The parent
 * unmounts it once `onClose` fires.
 *
 * @param props - WhatsNewDialog properties.
 * @returns Modal dialog element.
 */
export function WhatsNewDialog({ entry, onClose, allVersionsHref, onOpenLink }: WhatsNewDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  // Whether the current press began on the backdrop: a text selection that starts inside the dialog and is
  // released outside it ends in a click on the dialog, which must not close it.
  const pressedBackdropRef = useRef(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) {
      return;
    }
    if (!dialog.open) {
      dialog.showModal();
    }
    closeButtonRef.current?.focus();
    return () => {
      if (dialog.open) {
        dialog.close();
      }
    };
  }, []);

  // Preventing the native close keeps the parent in control of when the dialog disappears.
  const handleCancel = (event: SyntheticEvent<HTMLDialogElement>) => {
    event.preventDefault();
    onClose();
  };

  // The content wrapper covers the dialog's whole box, so a press or click whose target is the dialog is on the
  // backdrop. Both must be, so dragging a selection out of the dialog does not close it.
  const handleBackdropPress = (event: MouseEvent<HTMLDialogElement>) => {
    pressedBackdropRef.current = event.target === event.currentTarget;
  };
  const handleBackdropClick = (event: MouseEvent<HTMLDialogElement>) => {
    if (pressedBackdropRef.current && event.target === event.currentTarget) {
      onClose();
    }
    pressedBackdropRef.current = false;
  };

  return (
    // oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions -- the click only dismisses on the backdrop; keyboard users close with Escape (`onCancel`) and the Close button
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={handleCancel}
      onMouseDown={handleBackdropPress}
      onClick={handleBackdropClick}
      className="card soft floating flush w-[min(40rem,calc(100vw-2rem))] [--ui-radius-surface:12px]"
    >
      <div className="flex max-h-[min(44rem,calc(100vh-4rem))] flex-col gap-4 p-6">
        <div className="flex items-start gap-2">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <h2 id={titleId} className="text-text-strong text-[15px] leading-snug font-semibold">
              {t("whatsNew.title", { version: entry.version })}
            </h2>
            {entry.date && (
              <p className="text-text-faint text-xs">
                {t("whatsNew.released", {
                  date: formatReleaseDate(entry.date),
                })}
              </p>
            )}
          </div>
          {/* No tooltip: the dialog focuses this button as it opens, which would show one at once. */}
          <button
            ref={closeButtonRef}
            type="button"
            aria-label={t("common.close")}
            onClick={onClose}
            className="icon-button text-text-faint -mt-1 -mr-1.5 size-7 flex-none text-base"
          >
            <i className="ic-x" aria-hidden="true" />
          </button>
        </div>
        <div className="flex min-h-0 flex-col gap-4 overflow-y-auto text-[13px] leading-normal">
          {entry.description && <p className="text-text">{entry.description}</p>}
          {entry.sections.map((section, sectionIndex) => (
            // oxlint-disable-next-line react/no-array-index-key -- an entry's sections never reorder, and a heading may repeat on an older page
            <section key={sectionIndex} className="flex flex-col gap-1.5">
              <h3 className="text-text-strong font-semibold">{headingName(section.heading)}</h3>
              <ul className="text-text-muted flex list-outside list-disc flex-col gap-1 pl-5">
                {section.items.map((item, itemIndex) => (
                  // oxlint-disable-next-line react/no-array-index-key -- the bullets never reorder, and two may read the same
                  <li key={itemIndex}>
                    {inlineParts(item).map((part, index) => (
                      // oxlint-disable-next-line react/no-array-index-key -- the runs of one bullet never reorder
                      <Fragment key={index}>
                        {part.kind === "code" ? (
                          <code className="text-text font-mono text-[12px]">{part.text}</code>
                        ) : (
                          part.text
                        )}
                      </Fragment>
                    ))}
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
        {allVersionsHref && (
          <a
            href={allVersionsHref}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(event) => {
              if (onOpenLink) {
                event.preventDefault();
                void onOpenLink(allVersionsHref);
              }
            }}
            className="text-text-muted hover:text-text-strong inline-flex items-center gap-1 self-start rounded-sm text-[13px] leading-5 font-medium outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
          >
            {t("whatsNew.allVersions")}
            <i className="ic-arrow-up-right text-xs" aria-hidden="true" />
          </a>
        )}
      </div>
    </dialog>
  );
}
