---
status: IMPLEMENTED
last_updated: 2026-12-03
scope: The visual patterns of the app's interface in `packages/app`: spacing, control heights, corners, text sizes and line heights, colour roles, focus, disabled controls, icon buttons, and shortcuts.
---

# Interface patterns

This guideline records the sizes, corners, colours, and states the app's interface is built from, so a new control looks like the ones around it without measuring them. [Brand](brand.md) owns the colours themselves and the typefaces, [Appearance](../specs/appearance.md) the themes and the contrast each must reach, and [the stack guidelines](stack.md#react-and-ui) how components are written. The values here are Tailwind utilities, and `packages/app/src/style.css` holds the shared ones, such as `icon-button` and `shortcut-key`.

The interface is dense: it is a workspace people keep open all day beside their files, so it spends its space on their content. Every rule below follows from that, and from one more: a value used in one place only is a value nobody else will match, so a new value joins the scale here or uses one already on it.

## Spacing

Spacing comes from Tailwind's 4px steps, with the half steps for the small gaps a dense interface needs: 2px (`0.5`), 4px (`1`), 6px (`1.5`), 8px (`2`), 12px (`3`), 16px (`4`), 20px (`5`), 24px (`6`), and 28px (`7`) between groups of settings. A value off the scale, such as `mt-[18px]`, is written as its step (`mt-4.5`) when it falls on one, and replaced by the nearest step when it does not.

The gap between an icon and its label depends on how dense the row is:

| Row                                                                                    | Gap         |
| -------------------------------------------------------------------------------------- | ----------- |
| A list row: the explorer, menus, the switcher, the Settings navigation                 | 8px (`2`)   |
| A dense row, whose label competes for width: a tab, a segment, a small labelled button | 6px (`1.5`) |
| Buttons side by side in a toolbar                                                      | 2px (`0.5`) |

The start screen's lists keep 12px (`gap-3`). They are the page's whole content, laid out wider than a panel's rows, and the gap also separates each row's detail at its right end.

## Control heights

| Height       | Holds                                                                                                                      |
| ------------ | -------------------------------------------------------------------------------------------------------------------------- |
| 20px (`5`)   | `size-5` icon buttons inside a row, the `shortcut-key` chip, badges                                                        |
| 24px (`6`)   | `size-6` icon buttons, a field's buttons, segments in Settings                                                             |
| 28px (`7`)   | `size-7` icon buttons, explorer and menu rows, the Settings navigation, filter rows                                        |
| 30px (`7.5`) | Controls in the title bar and the editor's toolbar, such as the go-to field and the view switch, and the status bar itself |
| 32px (`8`)   | Fields, dialog buttons, the workspace switcher                                                                             |
| 36px (`9`)   | A side panel's header                                                                                                      |

30px is the one step between the 28px rows and the 32px fields, kept for the bars. It is written `h-7.5` rather than `h-[30px]`, so it reads as a step of the scale and a search finds every use.

Settings rows hold one setting and its control at a time, so they are roomier, at least 48px (`min-h-12`, `py-3`), with 24px between the label and the control. Shortcut rows are a list of every command, scanned rather than read one at a time, so they are denser, at least 44px (`min-h-11`, `py-2`), with 12px between the command and its keys. Both use the same 14px side padding (`px-3.5`), so their text lines up when one page shows both.

## Corners

| Corner                 | Used for                                                                                                          |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------- |
| 2px                    | A match highlighted inside a line of text                                                                         |
| 3px                    | Segments inside a 6px box                                                                                         |
| 4px (`rounded`)        | `size-5` icon buttons, any button inside a field, menu items, fields edited in place, chips, the find bar's field |
| 5px                    | A 20px tile or badge, such as a workspace's glyph tile and the release badge                                      |
| 6px (`rounded-md`)     | Controls: icon buttons, rows, fields, buttons, the boxes around segments                                          |
| 7px                    | A 32px choice tile, the theme previews, and the field that records a shortcut                                     |
| 8px                    | Menus, the find bar, toasts                                                                                       |
| 10px (`rounded-frame`) | The document frame, groups of settings                                                                            |
| 12px                   | The palette and dialogs                                                                                           |

A box inside another takes the outer corner less the space between them, so the two curves run parallel: a segment is 3px in a 6px box with 3px of border and padding between them, and a menu item 4px in an 8px menu with 4px of padding. A button inside a field is 4px whatever the field's corner, which keeps it from looking like a second field. The 4px corner is written `rounded`, never `rounded-[4px]`, and the 10px one `rounded-frame` or its sides, such as `rounded-t-frame`, so the frame's radius has one source.

## Text

| Size                 | Line                    | Used for                                                                     |
| -------------------- | ----------------------- | ---------------------------------------------------------------------------- |
| 11px (`text-[11px]`) | the chip's              | Shortcut chips, badges, line numbers                                         |
| 12px (`text-xs`)     | 16px or 18px            | Descriptions and hints under a label, the status bar, the toolbar's segments |
| 13px (`text-[13px]`) | 20px (`leading-5`)      | The interface's body: rows, menus, settings, dialog text                     |
| 14px (`text-sm`)     | 20px                    | The palette's field                                                          |
| 15px (`text-[15px]`) | 21px (`leading-[21px]`) | Dialog titles                                                                |

There is no 12.5px or 11.5px step; text between steps takes the nearer one. Every line height is a whole number of pixels. A fractional one, such as 13px at the default 1.5 (19.5px), puts every line below it on a fraction of a pixel, where icons blur; `packages/app/AGENTS.md` records the case. Text that stacks, such as a label over its description, sets its line height explicitly: `leading-5` for 13px, and `leading-[18px]` for a 12px description under a 13px label, which reads as part of the label rather than a separate block.

## Colour roles

Each colour is a role, and the theme gives it its value, so code names the role and never a value:

- `text` for what is read, `text-strong` for titles and the current or chosen item, `text-muted` for secondary text and messages, and `text-faint` for icons in rows, plain shortcut text, placeholders, and the least important details. Faint is below 4.5:1 by design, so it never carries a message someone has to act on. The package's `text-secondary` is not used: Vista's themes set muted and faint for its interface, and More contrast raises them, but not `text-secondary`.
- `line` for hairlines and `line-strong` for the edges of what floats.
- `hover` and `selected` for the fills of a row or button under the pointer and of a chosen or pressed one.
- `pop` for what floats over the frame, and `scrim` behind a dialog or drawer, never a fixed black.
- `action` for the one primary button in a view, and `highlight` for find matches and the release badge.

A checkmark that marks the chosen item takes the colour of its row, so the mark and the label read as one.

Three colours are fixed on purpose, the same in every theme:

- The window's close button turns `window-close` red, with a white glyph, under the pointer, because that is how Windows draws its own and the button should read as the system's.
- A colour swatch in workspace settings draws a 12% white edge inside it, so a dark colour keeps its outline on a dark ground.
- A toast's icon is rose for an error and amber for a warning, from the package's palette, so its kind reads the same in every theme.

## Focus

Keyboard focus is a 1px ring in the theme's `--focus-ring` colour: `focus-visible:ring-1 focus-visible:ring-[var(--focus-ring)]`, inset (`ring-inset`) where the control's edge is clipped, as on a tab or a row in a scrolling list. A field takes the same hairline by setting the package's `--focus-ring-width` to 1px. The package's 3px ring is not used: it is heavier than every other line the shell draws, and on a cell or a row it reads as a form field's.

## Disabled controls

A disabled control is drawn at 40% opacity (`opacity-40`, or `disabled:opacity-40` on a native control). A control that stays focusable while unavailable, so its tooltip can still say why, uses `aria-disabled` with `cursor-default` and the same 40%.

An item whose status is unavailable but that still responds, such as a workspace in the Settings navigation whose folders are not found, is not disabled: it is drawn at 50% (`opacity-50`), so it reads as present and different from a control that cannot be used.

## Icon buttons

The `icon-button` utility draws an icon-only button. Its box and icon size come in three pairs, set where it is used:

| Box             | Icon                 | Used for                                                           |
| --------------- | -------------------- | ------------------------------------------------------------------ |
| 28px (`size-7`) | 16px (`text-base`)   | Toolbars, panel headers, a dialog's close button                   |
| 24px (`size-6`) | 15px (`text-[15px]`) | The status bar, buttons inside a field, row actions, the 30px bars |
| 20px (`size-5`) | 13px (`text-[13px]`) | A button inside a row, such as a tab's close or a row's dismiss    |

Its colour is muted, and `text-text-faint` only where the button is secondary to the row it sits in. Its corner follows [Corners](#corners): 6px, and 4px at 20px or inside a field.

The title bar's panel toggles do not use `icon-button`: they show whether the panel is open in their glyph, and the utility would also fill them while pressed. They use the same size, colour, and focus ring.

## Shortcuts

A shortcut beside a command is written in one of two ways:

- **Plain text**, faint and in the interface's font, in menus and tooltips. There it follows a label in a short row or bubble, and a chip on every line would weigh more than the labels.
- **The `shortcut-key` chip** everywhere else: the palette, the start screen, the go-to field, and Settings. There the key is part of what is shown, to be learned or changed, and the chip sets it apart from the text around it.

## Segments

A choice of a few short options is a row of segments in a 6px hairline box. Settings' segments are 24px with 13px labels, like the settings around them; the editor's view switch is the full 30px of the toolbar with 12px medium labels and a fill that slides between them, like the toolbar's other controls. Both use the same corners, so they read as one control drawn at two sizes.

## Dialogs

A dialog is 20px of padding (`p-5`) inside a 12px corner, with 16px between its blocks, and 6px between the title and the text under it. What's New takes 24px (`p-6`): it is a long read up to 40rem wide, and the extra margin keeps the text off the edge of a larger surface.
