import { motion } from "motion/react";
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

import { t } from "../../i18n";
import { useReducedMotion } from "../../theme/appearance";
import { Tooltip } from "../feedback/tooltip";
import type { ManagedWorkspace } from "./workspace-manager";
import { WorkspaceNav } from "./workspace-nav";

/** A section of Settings: a workspace's page, or one of Vista's own. */
export type SettingsSection = "workspaces" | "appearance" | "language" | "editor" | "files" | "shortcuts" | "about";

// A label is a function, so it is read in the interface language at each render.
const VISTA_SECTIONS: readonly {
  id: Exclude<SettingsSection, "workspaces">;
  label: () => string;
  icon: ReactNode;
}[] = [
  {
    id: "appearance",
    label: () => t("settings.sections.appearance"),
    icon: <i className="ic-sun" aria-hidden="true" />,
  },
  {
    id: "language",
    label: () => t("settings.sections.language"),
    icon: <i className="ic-languages" aria-hidden="true" />,
  },
  {
    id: "editor",
    label: () => t("settings.sections.editor"),
    icon: <i className="ic-type" aria-hidden="true" />,
  },
  {
    id: "files",
    label: () => t("settings.sections.files"),
    icon: <i className="ic-folder" aria-hidden="true" />,
  },
  {
    id: "shortcuts",
    label: () => t("settings.sections.shortcuts"),
    icon: <i className="ic-keyboard" aria-hidden="true" />,
  },
  {
    id: "about",
    label: () => t("settings.sections.about"),
    icon: <i className="ic-info" aria-hidden="true" />,
  },
];

const EASE_ENTER = [0.2, 0, 0, 1] as const;

interface SettingsPageProps {
  /** The shown section; "workspaces" shows the page of `shownWorkspaceId`. */
  section: SettingsSection;
  /** Shows one of Vista's sections. */
  onSectionChange: (section: Exclude<SettingsSection, "workspaces">) => void;
  /** Every workspace, by name, each an item of the Workspaces group. */
  workspaces: readonly ManagedWorkspace[];
  /** The workspace whose page shows while the section is "workspaces". */
  shownWorkspaceId: string | null;
  onSelectWorkspace: (workspaceId: string) => void;
  onNewWorkspace: () => void;
  onClose: () => void;
  /** The shown section's content. */
  children: ReactNode;
}

/**
 * Settings, shown in the frame in place of the document: a header with the close button, the
 * sections on the left, grouped by where they apply, and the shown one on the right. The Workspaces
 * group lists the workspaces, each opening its page; its See All lists every one in place of the
 * sections, under a "Settings › Workspaces" heading whose Settings brings the sections back. It rises into
 * the frame as it opens, and a new section fades in. Escape closes it, as does the close button.
 * Focus moves to the shown section's item as it opens and, when it closes with focus inside it,
 * goes back to where it was.
 *
 * @param props - SettingsPage properties.
 * @returns Page element.
 */
export function SettingsPage({
  section,
  onSectionChange,
  workspaces,
  shownWorkspaceId,
  onSelectWorkspace,
  onNewWorkspace,
  onClose,
  children,
}: SettingsPageProps) {
  const isReducedMotion = useReducedMotion();
  const navRef = useRef<HTMLElement>(null);
  const [isFullList, setIsFullList] = useState(false);
  const [isLeavingFullList, setIsLeavingFullList] = useState(false);
  // A section of Vista's own opened from elsewhere, such as the command palette, brings the sections
  // back; the full list has no item for it.
  const [listedSection, setListedSection] = useState(section);
  if (section !== listedSection) {
    setListedSection(section);
    if (section !== "workspaces") {
      setIsFullList(false);
    }
  }

  // Taken as the page first renders, before it moves focus: StrictMode runs the effect below twice,
  // and the second run would find the page's own item focused.
  const [opener] = useState(() => (document.activeElement instanceof HTMLElement ? document.activeElement : null));

  useEffect(() => {
    navRef.current?.querySelector<HTMLElement>("[aria-current='page']")?.focus();
    return () => {
      // Focus left inside the page goes nowhere once it is gone, so it goes back to the opener.
      const focused = document.activeElement;
      if ((focused === null || focused === document.body) && opener?.isConnected) {
        opener.focus();
      }
    };
  }, [opener]);

  // Focus lost with what held it, as when Delete takes the page with it, goes to the item now shown.
  useEffect(() => {
    if (document.activeElement === null || document.activeElement === document.body) {
      navRef.current?.querySelector<HTMLElement>("[aria-current='page']")?.focus();
    }
  }, [section, shownWorkspaceId]);

  // On a narrow screen the sections are one row that scrolls sideways, and the current one is brought to its
  // middle, so the row shows that there is more on either side.
  useEffect(() => {
    navRef.current
      ?.querySelector<HTMLElement>("[aria-current='page']")
      ?.scrollIntoView?.({ block: "nearest", inline: "center" });
  }, [section, shownWorkspaceId]);

  // Back from the full list, focus goes to the See All that opened it.
  useEffect(() => {
    if (isLeavingFullList) {
      navRef.current?.querySelector<HTMLElement>("[data-see-all]")?.focus();
      setIsLeavingFullList(false);
    }
  }, [isLeavingFullList]);

  const handleKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === "Escape" && !event.defaultPrevented) {
      event.preventDefault();
      onClose();
    }
  };

  return (
    <motion.section
      aria-label={t("settings.title")}
      initial={isReducedMotion ? { opacity: 0 } : { opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: isReducedMotion ? 0.1 : 0.2, ease: EASE_ENTER }}
      onKeyDown={handleKeyDown}
      className="flex min-h-0 min-w-0 flex-1 flex-col"
    >
      <header className="border-line flex h-10 flex-none items-center border-b pr-1.5 pl-4 md:pl-[22px]">
        <h1 className="text-text-strong flex min-w-0 flex-1 items-center gap-1 text-[13px] font-semibold">
          {isFullList ? (
            <>
              <button
                type="button"
                onClick={() => {
                  setIsFullList(false);
                  setIsLeavingFullList(true);
                }}
                className="text-text-muted hover:text-text-strong -mx-1 cursor-pointer rounded px-1 font-semibold transition-colors duration-100 outline-none focus-visible:ring-1 focus-visible:ring-[var(--focus-ring)]"
              >
                {t("settings.title")}
              </button>
              <i className="ic-chevron-right text-text-faint text-xs" aria-hidden="true" />
              {t("settings.workspacesBreadcrumb")}
            </>
          ) : (
            t("settings.title")
          )}
        </h1>
        <Tooltip text={t("common.close")} shortcut="Escape" position="bottom">
          {(tooltipId) => (
            <button
              type="button"
              aria-label={t("settings.close")}
              aria-describedby={tooltipId}
              onClick={onClose}
              className="icon-button size-7 text-base"
            >
              <i className="ic-x" aria-hidden="true" />
            </button>
          )}
        </Tooltip>
      </header>
      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        <nav
          ref={navRef}
          aria-label={t("settings.sectionsLabel")}
          className="border-line flex flex-none [scrollbar-width:none] gap-0.5 overflow-x-auto border-b [mask-image:linear-gradient(to_right,transparent,black_12px,black_calc(100%-12px),transparent)] px-1.5 py-2 md:block md:w-[232px] md:overflow-y-auto md:border-r md:border-b-0 md:[mask-image:none] md:px-3 md:py-5"
        >
          <WorkspaceNav
            workspaces={workspaces}
            shownWorkspaceId={section === "workspaces" ? shownWorkspaceId : null}
            isFullList={isFullList}
            onSelectWorkspace={onSelectWorkspace}
            onNewWorkspace={onNewWorkspace}
            onSeeAll={() => setIsFullList(true)}
          />
          {!isFullList && (
            <>
              <GroupLabel>Vista</GroupLabel>
              {VISTA_SECTIONS.map(({ id, label, icon }) => (
                <NavItem key={id} isCurrent={section === id} onSelect={() => onSectionChange(id)}>
                  <span className="text-text-faint flex text-[15px]">{icon}</span>
                  {label()}
                </NavItem>
              ))}
            </>
          )}
        </nav>
        <div className="min-h-0 min-w-0 flex-1 overflow-y-auto px-4 py-8 md:px-14 md:py-10">
          <motion.div
            key={section === "workspaces" ? `workspace:${shownWorkspaceId ?? ""}` : section}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.12, ease: EASE_ENTER }}
            className="max-w-[640px]"
          >
            {children}
          </motion.div>
        </div>
      </div>
    </motion.section>
  );
}

function GroupLabel({ children }: { children: ReactNode }) {
  return <div className="text-text-faint mt-[18px] mb-1.5 hidden px-2.5 text-xs font-medium md:block">{children}</div>;
}

interface NavItemProps {
  isCurrent: boolean;
  onSelect: () => void;
  children: ReactNode;
}

function NavItem({ isCurrent, onSelect, children }: NavItemProps) {
  return (
    <button
      type="button"
      aria-current={isCurrent ? "page" : undefined}
      onClick={onSelect}
      className={`flex h-7 min-w-0 flex-none cursor-pointer items-center gap-2.5 rounded-md px-2.5 text-[13px] whitespace-nowrap transition-colors duration-100 outline-none focus-visible:ring-1 focus-visible:ring-[var(--focus-ring)] md:w-full ${
        isCurrent ? "bg-selected text-text-strong font-medium" : "text-text hover:bg-hover"
      }`}
    >
      {children}
    </button>
  );
}
