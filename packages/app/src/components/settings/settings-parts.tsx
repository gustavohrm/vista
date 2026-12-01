import type { ReactNode } from "react";

/**
 * A section's title and the one sentence that says where its settings apply. About has no sentence, since it
 * holds no settings to place.
 *
 * @param props - The title, the sentence, and an optional icon before the title and action after it.
 * @returns The section's heading block.
 */
export function SectionHeading({
  title,
  lead,
  icon,
  action,
}: {
  title: string;
  lead?: string;
  /** Shown before the title, such as a workspace's tile. */
  icon?: ReactNode;
  /** An action at the heading's right end, such as a button that adds to the section. */
  action?: ReactNode;
}) {
  return (
    <>
      {/* As tall as its action, so the page doesn't move when one appears; on a narrow screen, the action
          wraps below a title that doesn't fit beside it, rather than cutting the title short. */}
      <div
        className={`flex min-h-8 min-w-0 flex-wrap items-center gap-x-3 gap-y-2 ${lead === undefined ? "mb-7" : ""}`}
      >
        <div className="flex min-w-0 flex-[1_1_auto] items-center gap-3">
          {icon}
          <h2 className="text-text-strong min-w-0 text-[22px] leading-7 font-semibold tracking-[-0.015em] break-words">
            {title}
          </h2>
        </div>
        {action}
      </div>
      {lead !== undefined && <p className="text-text-muted mt-1 mb-7 text-[13px] leading-5">{lead}</p>}
    </>
  );
}

/**
 * The name of a group inside a section: a small label on the page's left edge, right above the group,
 * with the group's own control, if it has one, at its right end.
 *
 * @param props - The heading's id, for the group it names; whether it opens the section, right under
 *   the lead, which already sets the space above it; its text; and an optional action for the group,
 *   such as a toggle, at the row's right end.
 * @returns Heading element.
 */
export function GroupHeading({
  id,
  isFirst = false,
  action,
  children,
}: {
  id?: string;
  isFirst?: boolean;
  action?: ReactNode;
  children: ReactNode;
}) {
  // As tall as an action, with or without one, so every group starts at the same distance below its label.
  return (
    <div className={`mb-1.5 flex min-h-7 items-center justify-between gap-3 ${isFirst ? "" : "mt-7"}`}>
      <h3 id={id} className="text-text-muted text-xs leading-5 font-medium">
        {children}
      </h3>
      {action}
    </div>
  );
}

/**
 * Related rows on one filled surface, with a line between rows inset to their text, as `style.css` sets.
 *
 * @param props - The rows, and an optional label for the group.
 * @returns Group element.
 */
export function SettingsGroup({ labelledBy, children }: { labelledBy?: string; children: ReactNode }) {
  return (
    <div role={labelledBy ? "group" : undefined} aria-labelledby={labelledBy} className="settings-group">
      {children}
    </div>
  );
}

interface SettingsRowProps {
  /** The setting's name. */
  label: string;
  /** What the setting does, under its name. */
  description?: ReactNode;
  /** The id of a form field the name labels, which makes the name a `<label>`. */
  htmlFor?: string;
  /** An id for the name, for a control that names itself with `aria-labelledby`. */
  labelId?: string;
  /** An id for the description, for a control's `aria-describedby`. */
  descriptionId?: string;
  /** The control, at the row's right end. */
  children: ReactNode;
}

/**
 * One setting: its name and description on the left, its control on the right.
 *
 * @param props - SettingsRow properties.
 * @returns Row element.
 */
export function SettingsRow({ label, description, htmlFor, labelId, descriptionId, children }: SettingsRowProps) {
  const labelClass = "text-text-strong block text-[13px] leading-5 font-medium";
  return (
    <div className="flex min-h-12 flex-wrap items-center gap-x-6 gap-y-3 px-3.5 py-3">
      <div className="min-w-48 flex-1">
        {htmlFor ? (
          <label htmlFor={htmlFor} id={labelId} className={labelClass}>
            {label}
          </label>
        ) : (
          <span id={labelId} className={labelClass}>
            {label}
          </span>
        )}
        {description && (
          <span id={descriptionId} className="text-text-muted mt-0.5 block text-[12.5px] leading-[18px]">
            {description}
          </span>
        )}
      </div>
      {children}
    </div>
  );
}

interface SwitchProps {
  id: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  describedBy?: string;
}

/**
 * An on/off setting, as a checkbox with the switch role, named by the row's `<label>`.
 *
 * @param props - Switch properties.
 * @returns Switch element.
 */
export function Switch({ id, checked, onChange, describedBy }: SwitchProps) {
  return (
    <input
      id={id}
      type="checkbox"
      role="switch"
      checked={checked}
      aria-checked={checked}
      aria-describedby={describedBy}
      onChange={(event) => onChange(event.target.checked)}
      className="switch flex-none"
    />
  );
}
