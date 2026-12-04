import { t } from "../../i18n";
import { Tooltip } from "./tooltip";

interface UpdateNoticeProps {
  /** The newer version, such as `0.4.0`. */
  version: string;
  /** A sentence on what the version changes, when the release gives one. */
  notes?: string;
  /** Offers to install it, asking first, since installing restarts Vista. */
  onInstall: () => void;
  /** Hides the notice until a newer version is out. */
  onDismiss: () => void;
}

/**
 * A quiet note that a newer version of Vista is out, found by the startup check. It asks nothing
 * and blocks nothing: choosing it offers the install, and its close button puts it away until the
 * next version.
 *
 * @param props - UpdateNotice properties.
 * @returns Notice element.
 */
export function UpdateNotice({ version, notes, onInstall, onDismiss }: UpdateNoticeProps) {
  const dismissLabel = t("feedback.update.dismiss", { version });
  return (
    <div className="border-line text-text-muted flex h-[30px] flex-none items-center rounded-md border text-xs">
      <button
        type="button"
        onClick={onInstall}
        title={
          notes
            ? t("feedback.update.availableWithNotes", { version, notes })
            : t("feedback.update.available", { version })
        }
        className="hover:text-text flex h-full items-center gap-1.5 rounded-l-md pr-1 pl-2 transition-colors duration-100 outline-none focus-visible:ring-1 focus-visible:ring-[var(--focus-ring)]"
      >
        <i className="ic-circle-arrow-down text-sm" aria-hidden="true" />
        <span>{t("feedback.update.updateTo", { version })}</span>
      </button>
      <Tooltip text={dismissLabel} position="bottom" className="flex flex-none">
        {(bubbleId) => (
          <button
            type="button"
            onClick={onDismiss}
            aria-label={dismissLabel}
            aria-describedby={bubbleId}
            className="icon-button text-text-faint mr-0.5 size-6 text-[15px]"
          >
            <i className="ic-x" aria-hidden="true" />
          </button>
        )}
      </Tooltip>
    </div>
  );
}
