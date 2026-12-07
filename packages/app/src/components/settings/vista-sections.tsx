import { useEffect, useId, useRef, useState, type ReactNode } from "react";

import { formatShortcut } from "../../commands";
import {
  THEMES,
  type ContrastLevel,
  type ContrastPreference,
  type MotionPreference,
  type SchemePreference,
  type ThemeId,
} from "../../domain/appearance";
import type { ChangelogEntry } from "../../domain/changelog";
import {
  isValidOpenSizeMb,
  MAX_OPEN_SIZE_MB_LIMIT,
  MIN_OPEN_SIZE_MB,
  settingsOf,
  type EditorSettings,
  type FrontMatterDisplay,
  type RegistrySection,
  type SettingDefinition,
  type Settings,
} from "../../domain/settings";
import { t, type Locale } from "../../i18n";
import type { SettingsChanges } from "../../state/settings";
import { useAppearanceLevels } from "../../theme/appearance";
import type { ThemeState } from "../../theme/theme-manager";
import { VistaMark } from "../brand/vista-logo";
import { Tooltip } from "../feedback/tooltip";
import { GroupHeading, SectionHeading, SettingsGroup, SettingsRow, Switch } from "./settings-parts";
import { formatReleaseDate, WhatsNewDialog } from "./whats-new-dialog";

// Each icon up a pixel: centred on the text box, a glyph sits below the middle of the capitals beside it.
// Labels are functions, so they are read in the interface language at each render.
const SCHEME_OPTIONS: readonly {
  value: SchemePreference;
  label: () => string;
  icon: ReactNode;
}[] = [
  {
    value: "system",
    label: () => t("common.system"),
    icon: <i className="ic-monitor -translate-y-px text-sm" aria-hidden="true" />,
  },
  {
    value: "light",
    label: () => t("settings.appearance.scheme.light"),
    icon: <i className="ic-sun -translate-y-px text-sm" aria-hidden="true" />,
  },
  {
    value: "dark",
    label: () => t("settings.appearance.scheme.dark"),
    icon: <i className="ic-moon -translate-y-px text-sm" aria-hidden="true" />,
  },
];

type ContrastCard = Exclude<ContrastPreference, "system">;
type MotionCard = Exclude<MotionPreference, "system">;

const CONTRAST_CARDS: readonly { value: ContrastCard; label: () => string }[] = [
  {
    value: "standard",
    label: () => t("settings.appearance.contrast.standard"),
  },
  { value: "more", label: () => t("settings.appearance.contrast.more") },
];

const MOTION_CARDS: readonly { value: MotionCard; label: () => string }[] = [
  { value: "all", label: () => t("settings.appearance.motion.all") },
  { value: "reduced", label: () => t("settings.appearance.motion.reduced") },
  { value: "none", label: () => t("settings.appearance.motion.none") },
];

const FRONT_MATTER_OPTIONS: readonly { value: FrontMatterDisplay; label: () => string }[] = [
  { value: "properties", label: () => t("settings.files.frontMatter.properties") },
  { value: "hidden", label: () => t("settings.files.frontMatter.hidden") },
  { value: "raw", label: () => t("settings.files.frontMatter.raw") },
];

/** Each theme's name in the interface language. */
const THEME_NAMES: Record<ThemeId, () => string> = {
  daylight: () => t("appearance.themes.daylight"),
  neutral: () => t("appearance.themes.neutral"),
  midnight: () => t("appearance.themes.midnight"),
  ocean: () => t("appearance.themes.ocean"),
  forest: () => t("appearance.themes.forest"),
  ember: () => t("appearance.themes.ember"),
  cappuccino: () => t("appearance.themes.cappuccino"),
};

/**
 * The segments of a choice of a few short options, in one hairline box like the view switch, with
 * corners that run parallel to the box's as the view switch's do.
 */
const SEGMENT_CLASS =
  "text-text-muted hover:text-text has-checked:bg-selected has-checked:text-text-strong has-focus-visible:ring-1 has-focus-visible:ring-[var(--focus-ring)] relative flex h-6 cursor-pointer items-center gap-1.5 rounded-[3px] px-3 text-[13px] transition-colors duration-100";

/**
 * A choice of a few short options as one row of segments, named and described by its settings row.
 *
 * @param props - The options, each with an optional icon before its label, the one chosen, what to do on a choice, and the ids of the row's name and description.
 * @returns Radio group element.
 */
function SegmentedChoice<T extends string>({
  options,
  value,
  onChange,
  labelId,
  descriptionId,
}: {
  options: readonly { value: T; label: string; icon?: ReactNode }[];
  value: T;
  onChange: (value: T) => void;
  labelId: string;
  descriptionId: string;
}) {
  const name = useId();
  return (
    <div
      role="radiogroup"
      aria-labelledby={labelId}
      aria-describedby={descriptionId}
      className="border-line flex rounded-md border p-0.5"
    >
      {options.map((option) => (
        <label key={option.value} className={SEGMENT_CLASS}>
          <input
            type="radio"
            name={name}
            value={option.value}
            checked={value === option.value}
            onChange={() => onChange(option.value)}
            className="sr-only"
          />
          {option.icon}
          {option.label}
        </label>
      ))}
    </div>
  );
}

/** Each theme's class, written out whole, since Tailwind finds only literal class names. */
const THEME_CLASS: Record<ThemeId, string> = {
  daylight: "theme-daylight",
  neutral: "theme-neutral",
  midnight: "theme-midnight",
  ocean: "theme-ocean",
  forest: "theme-forest",
  ember: "theme-ember",
  cappuccino: "theme-cappuccino",
};

/**
 * A theme as a flat swatch in its own colours, in the scheme now in effect: a title, lines of text, a
 * selection, and the primary action, on the theme's frame.
 *
 * @param props - The theme to show, and the contrast level to show it at.
 * @returns Decorative preview element.
 */
function ThemePreview({ theme, contrast }: { theme: ThemeId; contrast: ContrastLevel }) {
  return (
    <span
      aria-hidden="true"
      className={`${THEME_CLASS[theme]} ${contrast === "more" ? "contrast-more" : ""} ${SWATCH_CLASS} flex-col gap-1.5 p-3`}
    >
      <span className="bg-text-strong block h-1.5 w-1/2 rounded-full" />
      <span className="flex gap-1">
        <span className="bg-text-muted block h-1 w-1/4 rounded-full" />
        <span className="bg-selection block h-1 w-1/4 rounded-full" />
      </span>
      <span className="bg-text-faint block h-1 w-2/3 rounded-full" />
      <span className="bg-action mt-auto block h-2.5 w-1/4 self-end rounded-[3px]" />
    </span>
  );
}

/**
 * A motion level as a mark on a track: it slides under All and fades in place under Reduced while
 * its card is pointed at or focused, and stays still under None, as `style.css` sets.
 *
 * @param props - The level to show.
 * @returns Decorative preview element.
 */
function MotionPreview({ level }: { level: MotionCard }) {
  return (
    <span aria-hidden="true" className={`${SWATCH_CLASS} items-center px-4`}>
      <span className="relative block h-2.5 w-full">
        <span className="bg-line absolute inset-x-0 top-1/2 block h-px" />
        <span
          data-preview={level}
          className={`vista-motion-mark bg-action absolute top-0 block size-2.5 rounded-full ${level === "all" ? "left-0" : "left-[calc(50%-0.3125rem)]"}`}
        />
      </span>
    </span>
  );
}

/** A preview's surface: the frame it shows, with its own hairline, flat, with no window around it. */
const SWATCH_CLASS = "bg-frame inset-ring-line flex h-[76px] rounded-[7px] inset-ring";

/**
 * A tile in a grid: its swatch over its name. Once chosen, the swatch is ringed and the name strong.
 * The ring is on a wrapper outside the theme's class, so it is drawn in the page's colours. The name's
 * line is a whole 20px, so everything below it lands on whole pixels.
 */
const TILE_CLASS =
  "group/tile text-text-muted hover:text-text has-checked:text-text-strong flex cursor-pointer flex-col gap-2 text-[13px] leading-5 font-medium transition-colors duration-100";

const TILE_RING_CLASS =
  "block rounded-[7px] outline-offset-2 group-has-checked/tile:outline-2 group-has-checked/tile:outline-text-strong group-has-focus-visible/tile:outline-2 group-has-focus-visible/tile:outline-[var(--focus-ring)]";

/** The tiles' grid, the same in every group, so swatches line up from one group to the next. */
const TILE_GRID_CLASS = "grid grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] gap-3";

/**
 * A choice among preview cards, with a _System_ badge on the card the operating system asks for.
 *
 * @param props - The cards, each with its preview; the one selected; the one the operating system
 *   asks for; what to do on a choice; the radio group's name and description; and a class for each card.
 * @returns Radio group element.
 */
function PreviewChoice<T extends string>({
  cards,
  value,
  systemValue,
  onChoose,
  labelId,
  descriptionId,
  cardClassName = "",
}: {
  cards: readonly { value: T; label: string; preview: ReactNode }[];
  value: T;
  systemValue: T;
  onChoose: (value: T) => void;
  labelId: string;
  descriptionId?: string;
  cardClassName?: string;
}) {
  const name = useId();
  const badgeId = useId();
  return (
    <div role="radiogroup" aria-labelledby={labelId} aria-describedby={descriptionId} className={TILE_GRID_CLASS}>
      {cards.map((card) => {
        const isSystem = card.value === systemValue;
        return (
          <label key={card.value} className={`${TILE_CLASS} ${cardClassName}`}>
            {/* Click as well as change: choosing the card already selected while Match system is on
                pins it, and a radio that is already checked fires no change. */}
            <input
              type="radio"
              name={name}
              value={card.value}
              checked={value === card.value}
              onChange={() => onChoose(card.value)}
              onClick={() => onChoose(card.value)}
              aria-describedby={isSystem ? badgeId : undefined}
              className="sr-only"
            />
            <span className={TILE_RING_CLASS}>{card.preview}</span>
            <span className="flex items-center gap-2">
              <span>{card.label}</span>
              {isSystem && (
                <span id={badgeId} aria-hidden="true" className="text-text-faint text-xs font-normal">
                  {t("common.system")}
                </span>
              )}
            </span>
          </label>
        );
      })}
    </div>
  );
}

/**
 * The Match system toggle: a small filled button with an icon. Its fill is the same whether on or off, so
 * it reads as a button rather than a checkbox; a check in place of its icon shows that it is on.
 */
const MATCH_SYSTEM_CLASS =
  "bg-selected text-text-strong hover:bg-[color-mix(in_oklab,var(--color-selected),var(--color-text)_10%)] inline-flex h-7 flex-none cursor-pointer items-center gap-1.5 rounded-md px-2 text-xs font-medium transition-colors duration-100 outline-none focus-visible:ring-1 focus-visible:ring-[var(--focus-ring)]";

/**
 * The _System_ choice of a group of preview cards, at the right of the group's name: pressed while
 * the operating system decides which card applies. Its tooltip says what it follows.
 *
 * @param props - The tooltip, which says what it follows; whether it is on; and what to do when it is pressed.
 * @returns Toggle button inside its tooltip.
 */
function MatchSystemToggle({
  hint,
  isOn,
  onToggle,
}: {
  hint: string;
  isOn: boolean;
  onToggle: (isOn: boolean) => void;
}) {
  return (
    <Tooltip text={hint} position="bottom" className="flex flex-none">
      {(bubbleId) => (
        <button
          type="button"
          onClick={() => onToggle(!isOn)}
          aria-pressed={isOn}
          aria-describedby={bubbleId}
          className={MATCH_SYSTEM_CLASS}
        >
          {/* A check while on, so the button shows that the system decides even when the card it selects is
              the one a user could pick. It takes the monitor's place, so the button keeps its width. Up a
              pixel: centred on the text box, the monitor's stand pulls it below the capitals' middle. */}
          {isOn ? (
            <i className="ic-check text-sm" aria-hidden="true" />
          ) : (
            <i className="ic-monitor -translate-y-px text-sm" aria-hidden="true" />
          )}
          {t("settings.appearance.matchSystem")}
        </button>
      )}
    </Tooltip>
  );
}

interface AppearanceSectionProps {
  theme: ThemeState;
  settings: Settings;
  onChange: (changes: SettingsChanges) => void;
}

/**
 * The appearance in three groups: Colour, which is the scheme and the theme; Contrast; and Motion.
 * Contrast and Motion offer _System_ as a Match system switch, as `docs/specs/appearance.md` describes.
 *
 * @param props - The theme, the saved contrast and motion, and the ways to change them.
 * @returns Section content.
 */
export function AppearanceSection({ theme, settings, onChange }: AppearanceSectionProps) {
  const idPrefix = useId();
  const id = (part: string) => `${idPrefix}-${part}`;
  const themeName = useId();
  const levels = useAppearanceLevels();
  const { contrast, motion } = settings.appearance;
  const systemMotion: MotionCard = levels.systemMotion === "reduce" ? "reduced" : "all";
  const shownContrast: ContrastCard = contrast === "system" ? levels.systemContrast : contrast;
  const shownMotion: MotionCard = motion === "system" ? systemMotion : motion;
  const chooseContrast = (value: ContrastPreference) => {
    if (value !== contrast) {
      onChange({ appearance: { contrast: value } });
    }
  };
  const chooseMotion = (value: MotionPreference) => {
    if (value !== motion) {
      onChange({ appearance: { motion: value } });
    }
  };
  return (
    <>
      <SectionHeading title={t("settings.appearance.title")} lead={t("settings.appearance.lead")} />
      <GroupHeading id={id("color")} isFirst>
        {t("settings.appearance.colour")}
      </GroupHeading>
      <SettingsGroup labelledBy={id("color")}>
        <SettingsRow
          label={t("settings.appearance.scheme.label")}
          labelId={id("scheme")}
          description={t("settings.appearance.scheme.description")}
          descriptionId={id("scheme-description")}
        >
          <SegmentedChoice
            options={SCHEME_OPTIONS.map((option) => ({
              ...option,
              label: option.label(),
            }))}
            value={theme.scheme}
            onChange={theme.setScheme}
            labelId={id("scheme")}
            descriptionId={id("scheme-description")}
          />
        </SettingsRow>
        <SettingsRow
          label={t("settings.appearance.theme.label")}
          labelId={id("theme")}
          description={t("settings.appearance.theme.description")}
          descriptionId={id("theme-description")}
        >
          <div
            role="radiogroup"
            aria-labelledby={id("theme")}
            aria-describedby={id("theme-description")}
            className={`${TILE_GRID_CLASS} basis-full`}
          >
            {THEMES.map((option) => (
              <label key={option.id} className={TILE_CLASS}>
                <input
                  type="radio"
                  name={themeName}
                  value={option.id}
                  checked={theme.theme === option.id}
                  onChange={() => theme.setTheme(option.id)}
                  className="sr-only"
                />
                <span className={TILE_RING_CLASS}>
                  <ThemePreview theme={option.id} contrast={levels.contrast} />
                </span>
                {THEME_NAMES[option.id]()}
              </label>
            ))}
          </div>
        </SettingsRow>
      </SettingsGroup>

      <GroupHeading
        id={id("contrast")}
        action={
          <MatchSystemToggle
            hint={t("settings.appearance.contrast.hint")}
            isOn={contrast === "system"}
            onToggle={(isOn) => chooseContrast(isOn ? "system" : shownContrast)}
          />
        }
      >
        {t("settings.appearance.contrast.title")}
      </GroupHeading>
      <SettingsGroup>
        <div className="p-3.5">
          <PreviewChoice
            cards={CONTRAST_CARDS.map((card) => ({
              value: card.value,
              label: card.label(),
              preview: <ThemePreview theme={theme.theme} contrast={card.value} />,
            }))}
            value={shownContrast}
            systemValue={levels.systemContrast}
            onChoose={chooseContrast}
            labelId={id("contrast")}
          />
        </div>
      </SettingsGroup>

      <GroupHeading
        id={id("motion")}
        action={
          <MatchSystemToggle
            hint={t("settings.appearance.motion.hint")}
            isOn={motion === "system"}
            onToggle={(isOn) => chooseMotion(isOn ? "system" : shownMotion)}
          />
        }
      >
        {t("settings.appearance.motion.title")}
      </GroupHeading>
      <SettingsGroup>
        <div className="p-3.5">
          <PreviewChoice
            cards={MOTION_CARDS.map((card) => ({
              value: card.value,
              label: card.label(),
              preview: <MotionPreview level={card.value} />,
            }))}
            value={shownMotion}
            systemValue={systemMotion}
            onChoose={chooseMotion}
            labelId={id("motion")}
            cardClassName="vista-motion-card"
          />
        </div>
      </SettingsGroup>
    </>
  );
}

/**
 * The editor's switches, in the order Settings and the editor's gear menu list them, with the same labels.
 * A function, so the text is read in the interface language each time.
 *
 * @returns Each switch's setting, label, and description.
 */
export function editorOptions(wordWrapShortcut?: string): readonly {
  name: keyof EditorSettings;
  label: string;
  description: string;
}[] {
  return [
    {
      name: "lineNumbers",
      label: t("settings.editor.lineNumbers.label"),
      description: t("settings.editor.lineNumbers.description"),
    },
    {
      name: "wordWrap",
      label: t("settings.editor.wordWrap.label"),
      description: wordWrapShortcut
        ? t("settings.editor.wordWrap.description", { shortcut: formatShortcut(wordWrapShortcut) })
        : t("settings.editor.wordWrap.descriptionWithoutShortcut"),
    },
    {
      name: "minimap",
      label: t("settings.editor.minimap.label"),
      description: t("settings.editor.minimap.description"),
    },
    {
      name: "vim",
      label: t("settings.editor.vim.label"),
      description: t("settings.editor.vim.description"),
    },
  ];
}

interface SettingsSectionProps {
  settings: Settings;
  onChange: (changes: SettingsChanges) => void;
}

/** The settings of a registry section that show as rows of their own, in the order Settings lists them. */
export function rowsOf(section: RegistrySection): readonly SettingDefinition[] {
  return settingsOf(section).filter((definition) => definition.control !== null);
}

interface SettingRowsProps extends SettingsSectionProps {
  /** The settings to show, each as a row drawn from its registry entry. */
  definitions: readonly SettingDefinition[];
  wordWrapShortcut?: string;
  /** On a workspace's page: whether the workspace sets a setting for itself. */
  isSetByWorkspace?: (definition: SettingDefinition) => boolean;
  /** On a workspace's page: removes the workspace's value, so the setting follows Vista's again. */
  onUseVistaSetting?: (definition: SettingDefinition) => void;
}

/**
 * Rows for settings from the registry, each with the control its entry names. On a workspace's page,
 * a row the workspace sets says so under its description and offers Vista's setting back.
 *
 * @param props - The settings to show, their values, and the ways to change them.
 * @returns The rows, to go in a settings group.
 */
export function SettingRows({
  definitions,
  settings,
  onChange,
  wordWrapShortcut,
  isSetByWorkspace,
  onUseVistaSetting,
}: SettingRowsProps) {
  return definitions.map((definition) => {
    const isSet = isSetByWorkspace?.(definition) ?? false;
    const ownership: RowOwnership = {
      isSet,
      onUseVistaSetting: onUseVistaSetting && (() => onUseVistaSetting(definition)),
    };
    const rowKey = `${definition.section}.${definition.key}`;
    if (definition.section === "editor") {
      const option = editorOptions(wordWrapShortcut).find(({ name }) => name === definition.key);
      return (
        option && (
          <SwitchRow
            key={rowKey}
            label={option.label}
            description={option.description}
            checked={settings.editor[definition.key]}
            onChange={(checked) => onChange({ editor: { [definition.key]: checked } })}
            ownership={ownership}
          />
        )
      );
    }
    if (definition.section === "files" && definition.key === "maxOpenSizeMb") {
      return (
        <SizeLimitRow
          key={rowKey}
          value={settings.files.maxOpenSizeMb}
          onChange={(maxOpenSizeMb) => onChange({ files: { maxOpenSizeMb } })}
          ownership={ownership}
        />
      );
    }
    if (definition.section === "files" && definition.key === "frontMatter") {
      return (
        <FrontMatterRow
          key={rowKey}
          value={settings.files.frontMatter}
          onChange={(frontMatter) => onChange({ files: { frontMatter } })}
          ownership={ownership}
        />
      );
    }
    return null;
  });
}

/** Whether a workspace sets a row's setting, and how to give it back to Vista's. */
interface RowOwnership {
  isSet: boolean;
  onUseVistaSetting?: () => void;
}

/** A row's description, with the label that says the workspace sets it. */
function describedWithOwnership(description: ReactNode, { isSet }: RowOwnership): ReactNode {
  return isSet ? (
    <>
      {description}
      <span className="text-text mt-0.5 block">{t("settings.workspace.settings.setForWorkspace")}</span>
    </>
  ) : (
    description
  );
}

/** The control a row hands focus to: a switch, a field, or the chosen option of a choice. */
const ROW_CONTROL_SELECTOR = '[role="switch"], input:not([type="radio"]), input[type="radio"]:checked';

/** A row's control, after the button that gives the setting back to Vista's while the workspace sets it. */
function OwnedControl({ ownership, label, children }: { ownership: RowOwnership; label: string; children: ReactNode }) {
  const { isSet, onUseVistaSetting } = ownership;
  const wrapperRef = useRef<HTMLDivElement>(null);
  const focusControlRef = useRef(false);
  // The button goes away with the workspace's value, so focus moves to the row's control rather
  // than falling back to the page; for a choice, to the option now in force.
  useEffect(() => {
    if (isSet || !focusControlRef.current) {
      return;
    }
    focusControlRef.current = false;
    wrapperRef.current?.querySelector<HTMLElement>(ROW_CONTROL_SELECTOR)?.focus();
  }, [isSet]);
  // One wrapper either way, so the control stays the same element when the button comes and goes.
  return (
    <div ref={wrapperRef} className="flex flex-none items-center gap-2">
      {isSet && onUseVistaSetting && (
        <Tooltip text={t("settings.workspace.settings.useVistaSetting")} position="bottom" className="flex flex-none">
          {(bubbleId) => (
            <button
              type="button"
              onClick={() => {
                focusControlRef.current = true;
                onUseVistaSetting();
              }}
              aria-label={t("settings.workspace.settings.useVistaSettingFor", { setting: label })}
              aria-describedby={bubbleId}
              className="icon-button size-6 text-[15px]"
            >
              <i className="ic-rotate-ccw" aria-hidden="true" />
            </button>
          )}
        </Tooltip>
      )}
      {children}
    </div>
  );
}

function SwitchRow({
  label,
  description,
  checked,
  onChange,
  ownership,
}: {
  label: string;
  description: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  ownership: RowOwnership;
}) {
  const id = useId();
  return (
    <SettingsRow
      label={label}
      htmlFor={id}
      description={describedWithOwnership(description, ownership)}
      descriptionId={`${id}-description`}
    >
      <OwnedControl ownership={ownership} label={label}>
        <Switch id={id} checked={checked} onChange={onChange} describedBy={`${id}-description`} />
      </OwnedControl>
    </SettingsRow>
  );
}

function SizeLimitRow({
  value,
  onChange,
  ownership,
}: {
  value: number;
  onChange: (value: number) => void;
  ownership: RowOwnership;
}) {
  const id = useId();
  const hintId = useId();
  const label = t("settings.files.maxOpenSize.label");
  const [draft, setDraft] = useState(String(value));
  // The field follows a limit changed elsewhere, such as by Use Vista's Setting, and keeps what is
  // being typed when the limit is the one it holds.
  const [shownValue, setShownValue] = useState(value);
  if (shownValue !== value) {
    setShownValue(value);
    if (Number(draft.trim()) !== value) {
      setDraft(String(value));
    }
  }
  const isValid = draft.trim() !== "" && isValidOpenSizeMb(Number(draft.trim()));

  return (
    <SettingsRow
      label={label}
      htmlFor={id}
      descriptionId={hintId}
      description={describedWithOwnership(
        isValid ? (
          t("settings.files.maxOpenSize.description")
        ) : (
          <span role="alert" className="text-destructive">
            {t("settings.files.maxOpenSize.invalid", {
              min: MIN_OPEN_SIZE_MB,
              max: MAX_OPEN_SIZE_MB_LIMIT,
              current: value,
            })}
          </span>
        ),
        ownership,
      )}
    >
      <OwnedControl ownership={ownership} label={label}>
        <input
          id={id}
          type="number"
          inputMode="numeric"
          min={MIN_OPEN_SIZE_MB}
          max={MAX_OPEN_SIZE_MB_LIMIT}
          step={1}
          value={draft}
          aria-invalid={!isValid || undefined}
          aria-describedby={hintId}
          onChange={(event) => {
            setDraft(event.target.value);
            const next = Number(event.target.value.trim());
            if (event.target.value.trim() !== "" && isValidOpenSizeMb(next)) {
              onChange(next);
            }
          }}
          className="ipt w-24 [appearance:textfield] text-[13px] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
        />
      </OwnedControl>
    </SettingsRow>
  );
}

function FrontMatterRow({
  value,
  onChange,
  ownership,
}: {
  value: FrontMatterDisplay;
  onChange: (value: FrontMatterDisplay) => void;
  ownership: RowOwnership;
}) {
  const labelId = useId();
  const hintId = useId();
  const label = t("settings.files.frontMatter.label");
  return (
    <SettingsRow
      label={label}
      labelId={labelId}
      description={describedWithOwnership(t("settings.files.frontMatter.description"), ownership)}
      descriptionId={hintId}
    >
      <OwnedControl ownership={ownership} label={label}>
        <SegmentedChoice
          options={FRONT_MATTER_OPTIONS.map((option) => ({ value: option.value, label: option.label() }))}
          value={value}
          onChange={onChange}
          labelId={labelId}
          descriptionId={hintId}
        />
      </OwnedControl>
    </SettingsRow>
  );
}

/**
 * The raw editor's toggles.
 *
 * @param props - The settings and the way to change them.
 * @returns Section content.
 */
export function EditorSection({
  settings,
  onChange,
  wordWrapShortcut,
}: SettingsSectionProps & { wordWrapShortcut?: string }) {
  return (
    <>
      <SectionHeading title={t("settings.editor.title")} lead={t("settings.editor.lead")} />
      <SettingsGroup>
        <SettingRows
          definitions={rowsOf("editor")}
          settings={settings}
          onChange={onChange}
          wordWrapShortcut={wordWrapShortcut}
        />
      </SettingsGroup>
    </>
  );
}

/**
 * The size limit for opening a file, and how a Markdown note's front matter shows.
 *
 * @param props - The settings and the way to change them.
 * @returns Section content.
 */
export function FilesSection({ settings, onChange }: SettingsSectionProps) {
  return (
    <>
      <SectionHeading title={t("settings.files.title")} lead={t("settings.files.lead")} />
      <SettingsGroup>
        <SettingRows definitions={rowsOf("files")} settings={settings} onChange={onChange} />
      </SettingsGroup>
    </>
  );
}

interface AboutSectionProps extends SettingsSectionProps {
  platform: string;
  version: string;
  /** The interface language, so the site's pages open in it. */
  locale: Locale;
  /** The running version's changelog entry, when the changelog publishes one. */
  entry?: ChangelogEntry;
  /** The newer version the last check found, if any. */
  update?: AboutUpdate;
  onCheckForUpdates?: () => Promise<void>;
  /**
   * Opens a link through the host, where a link does not open by itself. Without it, a link opens in a new
   * browser tab.
   */
  onOpenLink?: (url: string) => Promise<void>;
}

const SITE = "https://vista.coden.dev";
const REPOSITORY = "https://github.com/gustavohrm/vista";

/**
 * A link that leaves the app: in a new browser tab, or through the host where links don't open by
 * themselves, such as the desktop app.
 */
function ExternalLink({
  href,
  icon,
  label,
  description,
  onOpenLink,
}: {
  href: string;
  icon: ReactNode;
  label: string;
  description: string;
  onOpenLink?: (url: string) => Promise<void>;
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      onClick={(event) => {
        if (onOpenLink) {
          event.preventDefault();
          void onOpenLink(href);
        }
      }}
      className="settings-surface group/link flex min-w-0 items-center gap-3 py-2.5 pr-3.5 pl-2.5 outline-none focus-visible:ring-1 focus-visible:ring-[var(--focus-ring)]"
    >
      <span className="bg-selected text-text-strong flex size-8 flex-none items-center justify-center rounded-lg text-base">
        {icon}
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-text-strong truncate text-[13px] leading-5 font-medium">{label}</span>
        <span className="text-text-muted truncate text-xs leading-4">{description}</span>
      </span>
      <i
        className="ic-arrow-up-right text-text-faint group-hover/link:text-text flex-none text-sm"
        aria-hidden="true"
      />
    </a>
  );
}

/** The newer version a check found, with what About needs to show it and install it. */
export interface AboutUpdate {
  version: string;
  /** The day it was released, as `YYYY-MM-DD`, when the release source gives one. */
  date?: string;
  /** What it changes, in the interface language when the release translated it. */
  notes?: string;
  /** Asks to install it, as the update offer does. */
  onInstall: () => void;
}

/**
 * The running version and its changes, the updater where the host has one, with a newer version first
 * when a check found one, and links to the project's pages.
 *
 * @param props - AboutSection properties.
 * @returns Section content.
 */
export function AboutSection({
  platform,
  version,
  locale,
  entry,
  update,
  onCheckForUpdates,
  onOpenLink,
  settings,
  onChange,
}: AboutSectionProps) {
  const [isChecking, setIsChecking] = useState(false);
  const [isWhatsNewShown, setIsWhatsNewShown] = useState(false);
  const checkAtStartupId = useId();
  const updatesId = useId();
  // The site keeps English at its root and each other language under its own prefix, as /pt-BR/docs/.
  const site = locale === "en" ? SITE : `${SITE}/${locale}`;

  const checkForUpdates = async () => {
    if (!onCheckForUpdates) {
      return;
    }
    setIsChecking(true);
    try {
      await onCheckForUpdates();
    } finally {
      setIsChecking(false);
    }
  };

  // A newer version is not in the running build, so its changes open on the site.
  const openUpdateChangelog = (newVersion: string) => {
    const url = `${site}/docs/changelog/${newVersion}/`;
    if (onOpenLink) {
      void onOpenLink(url);
    } else {
      window.open(url, "_blank", "noopener,noreferrer");
    }
  };

  return (
    <>
      {/* The app's name and version are the page's title, on the same left edge as every other page's. */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <span className="settings-surface flex size-13 flex-none items-center justify-center">
          <VistaMark className="text-text-strong h-5 w-auto" />
        </span>
        <div className="min-w-48 flex-1">
          <h2 className="text-text-strong text-[22px] leading-7 font-semibold tracking-[-0.015em]">
            {t("settings.about.heading", { version })}
          </h2>
          {/* The release date is in the changelog, one click away, so the title keeps to where it runs. */}
          <p className="text-text-muted text-[13px] leading-5">{t("settings.about.running", { platform })}</p>
        </div>
        <div className="flex flex-none items-center gap-2">
          {entry && (
            <Tooltip text={t("settings.about.changelog")} position="bottom" className="flex flex-none">
              {(bubbleId) => (
                <button
                  type="button"
                  onClick={() => setIsWhatsNewShown(true)}
                  aria-label={t("settings.about.changelogFor", { version })}
                  aria-describedby={bubbleId}
                  className="btn sm icon"
                >
                  <i className="ic-scroll-text" aria-hidden="true" />
                </button>
              )}
            </Tooltip>
          )}
          {onCheckForUpdates && (
            <button
              type="button"
              onClick={() => void checkForUpdates()}
              disabled={isChecking}
              aria-busy={isChecking || undefined}
              className="btn sm primary gap-1.5"
            >
              {/* The icon class stays a literal, which the icon build rewrites; the turn is on a wrapper,
                  and the motion setting stops it under Reduced and None, as it does every animation. */}
              <span aria-hidden="true" className={`flex ${isChecking ? "animate-spin" : ""}`}>
                <i className="ic-refresh-cw" aria-hidden="true" />
              </span>
              {isChecking ? t("settings.about.checking") : t("settings.about.checkForUpdates")}
            </button>
          )}
        </div>
      </div>

      {onCheckForUpdates && (
        <>
          <GroupHeading id={updatesId}>{t("settings.about.updates")}</GroupHeading>
          <SettingsGroup labelledBy={updatesId}>
            {update && (
              <div className="flex min-h-12 flex-wrap items-center gap-x-6 gap-y-3 px-3.5 py-3">
                <div className="min-w-48 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="text-text-strong text-[13px] leading-5 font-medium">
                      {t("settings.about.heading", { version: update.version })}
                    </span>
                    <span className="bg-highlight-soft text-text-strong inline-flex h-5 items-center rounded-[5px] px-1.5 text-[11px] leading-5 font-medium">
                      {update.date ? formatReleaseDate(update.date) : t("settings.about.update.new")}
                    </span>
                  </div>
                  <span className="text-text-muted mt-0.5 block text-xs leading-[18px]">
                    {update.notes ?? t("settings.about.update.available")}
                  </span>
                </div>
                <div className="flex flex-none items-center gap-2">
                  <Tooltip text={t("settings.about.changelog")} position="bottom" className="flex flex-none">
                    {(bubbleId) => (
                      <button
                        type="button"
                        onClick={() => openUpdateChangelog(update.version)}
                        aria-label={t("settings.about.changelogFor", { version: update.version })}
                        aria-describedby={bubbleId}
                        className="btn sm icon"
                      >
                        <i className="ic-scroll-text" aria-hidden="true" />
                      </button>
                    )}
                  </Tooltip>
                  <button type="button" onClick={update.onInstall} className="btn sm primary">
                    {t("settings.about.update.install")}
                  </button>
                </div>
              </div>
            )}
            <SettingsRow
              label={t("settings.about.checkAtStartup.label")}
              htmlFor={checkAtStartupId}
              description={t("settings.about.checkAtStartup.description")}
              descriptionId={`${checkAtStartupId}-description`}
            >
              <Switch
                id={checkAtStartupId}
                checked={settings.updates.checkAtStartup}
                onChange={(checked) => onChange({ updates: { checkAtStartup: checked } })}
                describedBy={`${checkAtStartupId}-description`}
              />
            </SettingsRow>
          </SettingsGroup>
        </>
      )}

      <GroupHeading id={`${updatesId}-links`}>{t("settings.about.links.label")}</GroupHeading>
      <nav aria-labelledby={`${updatesId}-links`} className="grid gap-2 sm:grid-cols-2">
        <ExternalLink
          href={`${site}/docs/`}
          icon={<i className="ic-book-open" aria-hidden="true" />}
          label={t("settings.about.links.docs")}
          description={t("settings.about.links.docsDescription")}
          onOpenLink={onOpenLink}
        />
        <ExternalLink
          href={REPOSITORY}
          // In the text's colour rather than GitHub's near-black, which a dark theme would hide; GitHub's
          // guidelines allow the mark in one colour.
          icon={<i className="ic-simple-icons-github [--ic-color:currentColor]" aria-hidden="true" />}
          label={t("settings.about.links.github")}
          description={t("settings.about.links.githubDescription")}
          onOpenLink={onOpenLink}
        />
        <ExternalLink
          href={`${site}/download/`}
          icon={<i className="ic-download" aria-hidden="true" />}
          label={t("settings.about.links.download")}
          description={t("settings.about.links.downloadDescription")}
          onOpenLink={onOpenLink}
        />
        <ExternalLink
          href={`${REPOSITORY}/blob/main/LICENSE`}
          icon={<i className="ic-scale" aria-hidden="true" />}
          label={t("settings.about.links.license")}
          description={t("settings.about.links.licenseDescription")}
          onOpenLink={onOpenLink}
        />
      </nav>
      {entry && isWhatsNewShown && (
        <WhatsNewDialog
          entry={entry}
          onClose={() => setIsWhatsNewShown(false)}
          allVersionsHref={`${site}/docs/changelog/`}
          onOpenLink={onOpenLink}
        />
      )}
    </>
  );
}
