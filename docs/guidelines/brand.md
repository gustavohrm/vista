---
status: DRAFT
last_updated: 2026-12-02
scope: Vista's name, brand idea, logo, wordmark, colours, and typefaces, and why each was chosen.
---

# Brand

This guideline records Vista's brand decisions and how to apply them. [Assets](../assets.md) catalogs the files that carry them and how to use each one. It is a draft until its owner has read it: the name, the mark, and the Daylight colour were chosen on 2026-11-13, and the positioning and personality below are inferred from the product and still to be confirmed.

## Name

The product is called **Vista**, written with a capital V in prose. The packages use the `@vista` scope, the Tauri `productName` is `Vista`, and the bundle identifier is `com.coden.vista`.

### What it means

In Portuguese, Spanish, and Italian, _vista_ is sight and a view. In English, a vista is "a distant view or prospect, especially one seen through some opening, avenue or passage" ([Wiktionary](https://en.wiktionary.org/wiki/vista)). The English sense is the story the name tells: the folder is the landscape and stays where it is, and Vista is the opening it is seen through. Portuguese adds _ponto de vista_, a point of view, which is what the raw and rendered views of one file are.

### Why it was kept

Vista started as a working name. It was judged against 18 alternatives on 2026-11-13 and kept: it is two syllables, spelled and said the same way in the four languages above, has no bad meaning in them, and no notes or knowledge app was found using it.

Its known weaknesses, accepted with the name:

- **Search.** "Vista app" returns Windows Vista, VistaPrint (which owns `vista.com`), Vista Social, and Viewpoint Vista. People will have to search for "Vista" with "Coden" or "Markdown".
- **Windows Vista.** The best-known software called Vista is an operating system remembered as a failure. The logo stays away from its orb and four-pane window.
- **Domains.** The short domains are taken or unknown. Vista ships at `vista.coden.dev`.
- **Trademark.** No trademark registry or app store was searched. Nothing here is legal clearance.

Rejected alternatives:

| Name   | Meaning                                                  | Why it lost                                                                                                  |
| ------ | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Veduta | Italian "view"; the genre of exact city paintings        | The same root as Vista in a word few people know; a small active project and a photo app use it.             |
| Fresta | Portuguese for a slit that lets light in                 | A Japanese supermarket chain and a small software studio use it; English ears hear "fiesta".                 |
| Luneta | Portuguese for a spyglass                                | Two terminal tools use it, and the story is about looking far away, while Vista shows what is already yours. |
| Mikata | Japanese 見方 "way of seeing" and 味方 "ally"            | Several mid-sized companies use it.                                                                          |
| Mado   | Japanese 窓, "window"                                    | A local-first Markdown reader for macOS is called Mado.                                                      |
| Verso  | The other side of a leaf of paper                        | Verso Notes is a local-first Markdown notes app.                                                             |
| Others | Engram, Opsis, Glia, Vitral, Fovea, Mirante, Oriel, Vejo | An active product in or near the field uses the name, or it has a bad meaning in Spanish.                    |

## Brand idea

**Your files are the view; Vista is the opening.** Vista does not hold notes. It opens a folder that is already yours and shows what is in it: Markdown as a document, CSV as a table, and later PDFs, images, and video. Close Vista and the files are exactly where and what they were.

### Positioning

For people who keep their notes and personal data as ordinary files and want one place to see all of it, Vista is the workspace that renders each file richly while leaving it an ordinary file in a folder they organize themselves, because it works directly on local folders and stores nothing of its own.

Assumptions to confirm:

- The audience already wants its data as files, and chooses Vista over Notion for ownership and over a code editor for the rendered views.
- Showing many file types in one place, not Markdown editing alone, is what sets Vista apart from Obsidian and Typora.

### Personality

| Scale                   | Position             | Why                                                                               | Misreading to avoid                    |
| ----------------------- | -------------------- | --------------------------------------------------------------------------------- | -------------------------------------- |
| Restrained ↔ expressive | Restrained           | The files are the content; the interface and the brand stay out of their way.     | Cold or empty.                         |
| Technical ↔ plain       | Plain, exact         | It handles real files, so it says exactly what it will read, write, or overwrite. | Jargon about file systems.             |
| Serious ↔ playful       | Calm, with one spark | One bright colour in a quiet system, as one view opens in a plain folder.         | Neon everywhere.                       |
| Closed ↔ open           | Open                 | Nothing is locked in; every file opens in any other program.                      | Looking unfinished or without opinion. |

## Logo

### Mark

The mark is **the opening**: a V with flat tops, and a bar seen in it. The V is the opening and the bar is the view through it, a horizon. It is also the name's initial, but the bar carries the idea and the colour, and the mark is never drawn without it.

Its geometry is fixed, on a construction box 84 units wide and 68 tall:

- The V's outer corners are at the top left and top right of the box and its point at the bottom centre. Each arm is 20 units wide, measured along the top.
- The bar sits at the top of the opening, 9 units tall, with its ends parallel to the arms and 7 units from them, measured along the top.
- Corners are rounded by 3 units on the V, 4 at its point, 1.5 at the inside of the point, and 2 on the bar. Rounding pulls the outline in, so the drawn mark measures 79.24 by 64.388 units, and the mark files are fitted to that.

Every file is solid fills only, with no strokes, text, styles, or transforms, so it renders the same in every tool.

### Small version

At 32 px and below, the bar and its gaps fall under 2 px and blur away, so the icon files for those sizes use a heavier drawing: arms 22 units wide, the bar 14 units tall, and gaps of 9 units, with the mark at 72% of the plate's width. At that weight the bar becomes a wedge, which is why the small version is never shown large.

### Wordmark

The name is lowercase **vista**, set in Schibsted Grotesk SemiBold (weight 600) and converted to outlines, so it never depends on the font being installed. Lowercase matches the Coden family's logos. The logo writes only **ista**: the mark is the `v`, so the name is read once and the mark is never a second `v` in front of it.

The letters keep the spacing they had in the full word: tracking −15/1000 em on top of the font's kerning (`is` −4, `st` −4, `ta` −3), with no further pair adjustments. At 0 the letters look loose beside the heavy mark; at −25 the `s` and `t` begin to touch at 16 px.

### Lockup

The full logo is the mark followed by **ista**. The mark is scaled so its flat top is level with the top of the `t` and its point reaches 1 unit below the baseline, as a pointed shape must to look as if it stands on it. Because it stands for a capital, it is taller than the lowercase letters, which is what makes it read as the name's initial.

The `i` stem starts 9.4 units right of the mark's top-right corner, and the dot 6.9 units right of it. Spacing was reviewed at heights of 120, 48, 24, and 14 px with the stem at 5, 7.4, 10.4, and 13.4 units from the corner. Closer, the dot crowds the corner at small sizes. Farther, the mark detaches and the logo reads as a symbol and a word. The chosen 9.4 sits between the two.

### Versions

`light` and `dark` describe the artwork, as in [Assets](../assets.md#image-naming).

| Version   | Files                                | Use                                                                                                                  |
| --------- | ------------------------------------ | -------------------------------------------------------------------------------------------------------------------- |
| Colour    | `logo-*.svg`, `mark-*.svg`           | Default wherever colour is reproduced faithfully. The bar is Daylight on dark grounds, Daylight deep on bright ones. |
| One-color | `logo-mono-*.svg`, `mark-mono-*.svg` | Single-ink print, engraving, embroidery, and any ground that is itself Daylight.                                     |
| Plate     | `icon/*`, `favicon/*`                | The mark on an ink plate, for app icons and favicons. Never placed on a page as a logo.                              |

There is no wordmark without the mark: without its V, **ista** is not the name.

### Clear space and minimum size

- Clear space on every side equals the width of one arm of the V, a quarter of the mark's width. Nothing else, including the edge of the page, enters it.
- Minimum size: the full logo at 80 px or 20 mm wide; the mark at 24 px or 6 mm wide. Below that, use the plate, which switches to the small version.

### Misuse

Do not:

- retype the name in Schibsted Grotesk or any other font in place of a logo file, or set **ista** without the mark, or a full **vista** beside it;
- draw the V without its bar, or move, widen, or recolour the bar to anything but Daylight, Daylight deep, or the mark's own colour;
- place the colour logo on a Daylight ground, where the bar disappears: use the one-color dark version;
- place the logo on a photograph or pattern; put it on a plain ground instead;
- stretch, rotate, outline, or add shadows or gradients.

### App icon and favicon

The app icon and favicon are the bright mark with a Daylight bar on an ink plate: `#0a0a0a`, corners rounded to 22.5% of the side, the mark 62% of the side wide and set 1.5% of the side below centre, because its weight is at the top. A bare mark disappears on one of the two taskbar themes; the plate keeps it visible on both. The plate and its proportions follow Haku's, so Coden's app icons sit together as a set.

### Neighbours

Marks seen on each product's own site or repository on 2026-11-13:

| Product      | Mark                            | Colours           |
| ------------ | ------------------------------- | ----------------- |
| Obsidian     | A faceted crystal               | Purple            |
| Notion       | An "N" on a cube                | Black and white   |
| Logseq       | Three rounded blobs             | Teal on dark teal |
| Anytype      | A pixel smile                   | Black and white   |
| AFFiNE       | A triangle of fine lines        | Black and white   |
| Joplin       | A "J" on a rounded square       | White on blue     |
| Bear         | A bear's head in a disc         | Red               |
| Typora       | A serif "T" on a sheet of paper | Black and grey    |
| Zettlr       | A zeta on a rounded square      | White on green    |
| iA Writer    | The letters "iA"                | Black and white   |
| SilverBullet | A five-bladed propeller         | Silver on blue    |
| VS Code      | A folded ribbon                 | Blue              |
| Zed          | A "Z" of nested lines           | White on black    |

None uses a V or a yellow-green. Outside the category, the mark's nearest relatives are Vue and Vuetify, which also put a shape in a V's notch: Vue's is a second, smaller V in green and navy, Vuetify's is faceted blue. Vista's is one flat bar in Daylight on a single-colour V. The kinship is real and accepted; a mark that dropped the bar or turned it into a chevron would close the distance.

Rejected marks:

| Mark         | Idea                                              | Why it lost                                                           |
| ------------ | ------------------------------------------------- | --------------------------------------------------------------------- |
| Two views    | A disc, half raw lines and half solid             | Reads as a "D" with speed lines, and has no tie to the name.          |
| Arch         | Lines receding to a horizon, seen through an arch | Reads as a gravestone.                                                |
| Open chevron | The file tree's expanded chevron with a row in it | Reads as a face.                                                      |
| Strata       | Stripes cut to a V                                | Reads as a filter icon.                                               |
| Split square | Lines beside a solid pane                         | A generic layout icon.                                                |
| Eye          | _Vista_ as eyesight                               | Suggests watching, which is wrong for an app that leaves files alone. |

## Colours

**Daylight is Vista's colour.** It is the light seen through the opening, and a highlighter's colour, the one colour people add to plain text. It also sets Vista apart in a category of purple, blue, teal, green, red, and black and white, and from Haku and Coden, which are monochrome.

The interface has themes, each with a light and a dark variant, as [Appearance](../specs/appearance.md#themes) describes. The Daylight theme, the default, uses Daylight where a highlighter would: selected text is full Daylight with ink text on both grounds, and find matches are Daylight at 75% on light grounds and 35% on dark ones, with the current match full and the others soft. A translucent selection was rejected: over the dark frame it mixed to olive, which read as a different colour rather than Daylight. Its dark variant also fills primary buttons with Daylight, with ink text; the light one fills them with ink, since Daylight on paper is invisible. Other themes set their own selection, matches, and primary colour. The logo and loader the interface shows carry Daylight in every theme, as [Motion](#motion) describes, and so do brand surfaces, which are the logo, the app icon, a website, and release notes.

The neutrals are the `@codenhub/styles` palette's, so the brand and the interface share them. OKLCH values are the source; hex and RGB are their sRGB conversions.

| Token           | OKLCH                   | Hex       | RGB           | Role                                                                         |
| --------------- | ----------------------- | --------- | ------------- | ---------------------------------------------------------------------------- |
| `daylight`      | `oklch(89.4% 0.2 123)`  | `#c5f03b` | 197, 240, 59  | The bar on dark grounds; fills and highlights, with ink text on top.         |
| `daylight-deep` | `oklch(54.4% 0.13 122)` | `#637b09` | 99, 123, 9    | The bar on bright grounds; Daylight as text or line on bright grounds.       |
| `ink`           | `oklch(14.5% 0 0)`      | `#0a0a0a` | 10, 10, 10    | Dark ground, the icon plate, text and mark on bright grounds. `neutral-950`. |
| `paper`         | `oklch(98.5% 0 0)`      | `#fafafa` | 250, 250, 250 | Bright ground, text and mark on dark grounds. `neutral-50`.                  |

Secondary text, surfaces, and borders use the palette's other steps as the interface does: `neutral-400` and `neutral-700` for secondary text, `neutral-900` and `neutral-100` for raised surfaces.

Proportion: ink or paper covers almost all of any layout, and Daylight no more than about a twentieth of it, in one place. A layout with Daylight in several places, or as its ground, stops reading as Vista; the one exception is a full Daylight ground carrying the one-color dark logo.

Dark is the brand's primary look: the app icon and anything presented first are dark, where Daylight is strongest.

### Approved pairings

Contrast ratios per WCAG 2.2. The logo is exempt as a logotype; its bar tones are listed for reference.

| Foreground      | Background    | Ratio   | Approved for                        |
| --------------- | ------------- | ------- | ----------------------------------- |
| `paper`         | `ink`         | 18.97:1 | All text                            |
| `ink`           | `paper`       | 18.97:1 | All text                            |
| `ink`           | `daylight`    | 14.99:1 | All text                            |
| `daylight`      | `ink`         | 14.99:1 | All text                            |
| `daylight`      | `neutral-900` | 13.58:1 | All text                            |
| `daylight-deep` | `paper`       | 4.61:1  | All text                            |
| `daylight-deep` | `neutral-100` | 4.41:1  | Large text and interface parts only |
| `daylight-deep` | `ink`         | 4.12:1  | Large text and interface parts only |
| `daylight`      | `paper`       | 1.27:1  | Never                               |

Daylight on a bright ground is invisible, which is why `daylight-deep` exists: it is the same hue, darkened until it reaches 4.5:1 on paper, at the highest chroma sRGB holds there.

### Interface themes

The ratios each theme's tokens reach, as painted in the browser by `apps/web/tests/e2e/appearance.spec.ts`, which fails when one falls below what [Contrast](../specs/appearance.md#contrast) sets. Each is the lowest over the grounds the pairing appears on, the frame, the chrome, and the floating surface for text, and the frame and chrome for the rest. At Standard, text, the primary button, and the tick on a checked task reach 4.5:1, and the focus ring, the control border, and a checked task's box 3:1, though a text field draws its resting border lighter than the token, as Contrast describes; faint text, lines, and fills sit lower by design. At More, every row reaches 4.5:1 for text and 3:1 for the rest. Run the test with `VISTA_PRINT_CONTRAST=1` to print every pairing.

| Daylight                         | Light   | Dark    | Light, More | Dark, More |
| -------------------------------- | ------- | ------- | ----------- | ---------- |
| Text                             | 18.00:1 | 16.33:1 | 18.00:1     | 16.33:1    |
| Muted text                       | 6.08:1  | 6.76:1  | 10.99:1     | 9.47:1     |
| Secondary text                   | 9.43:1  | 6.60:1  | 9.43:1      | 6.60:1     |
| Faint text                       | 4.31:1  | 3.59:1  | 9.00:1      | 8.13:1     |
| Text on a hover or selected fill | 13.84:1 | 12.99:1 | 4.60:1      | 4.68:1     |
| Focus ring                       | 5.90:1  | 7.52:1  | 5.90:1      | 7.52:1     |
| Control border                   | 4.74:1  | 3.82:1  | 6.39:1      | 6.04:1     |
| Lines                            | 1.11:1  | 1.20:1  | 4.31:1      | 4.77:1     |
| Hover and selected fills         | 1.10:1  | 1.10:1  | 3.18:1      | 3.25:1     |
| Primary button text              | 9.93:1  | 14.99:1 | 9.93:1      | 14.99:1    |
| Checked task box                 | 19.80:1 | 17.34:1 | 19.80:1     | 17.34:1    |
| Tick on a checked task           | 18.97:1 | 18.97:1 | 18.97:1     | 18.97:1    |
| Selected text                    | 14.99:1 | 14.99:1 | 14.99:1     | 14.99:1    |
| Text on a find match             | 15.99:1 | 6.41:1  | 15.99:1     | 6.41:1     |

| Neutral                          | Light   | Dark    | Light, More | Dark, More |
| -------------------------------- | ------- | ------- | ----------- | ---------- |
| Text                             | 18.00:1 | 16.33:1 | 18.00:1     | 16.33:1    |
| Muted text                       | 6.08:1  | 6.76:1  | 10.99:1     | 9.47:1     |
| Secondary text                   | 9.43:1  | 6.60:1  | 9.43:1      | 6.60:1     |
| Faint text                       | 4.31:1  | 3.59:1  | 9.00:1      | 8.13:1     |
| Text on a hover or selected fill | 13.84:1 | 12.99:1 | 4.60:1      | 4.68:1     |
| Focus ring                       | 5.90:1  | 7.52:1  | 5.90:1      | 7.52:1     |
| Control border                   | 4.74:1  | 3.82:1  | 6.39:1      | 6.04:1     |
| Lines                            | 1.11:1  | 1.20:1  | 4.31:1      | 4.77:1     |
| Hover and selected fills         | 1.10:1  | 1.10:1  | 3.18:1      | 3.25:1     |
| Primary button text              | 9.93:1  | 13.36:1 | 9.93:1      | 13.36:1    |
| Checked task box                 | 19.80:1 | 17.34:1 | 19.80:1     | 17.34:1    |
| Tick on a checked task           | 18.97:1 | 18.97:1 | 18.97:1     | 18.97:1    |
| Selected text                    | 13.36:1 | 7.49:1  | 13.36:1     | 7.49:1     |
| Text on a find match             | 11.71:1 | 6.41:1  | 11.71:1     | 6.41:1     |

| Midnight                         | Light   | Dark    | Light, More | Dark, More |
| -------------------------------- | ------- | ------- | ----------- | ---------- |
| Text                             | 14.74:1 | 17.21:1 | 14.74:1     | 17.21:1    |
| Muted text                       | 5.65:1  | 9.77:1  | 8.73:1      | 9.62:1     |
| Secondary text                   | 7.92:1  | 10.41:1 | 7.92:1      | 10.41:1    |
| Faint text                       | 3.21:1  | 4.47:1  | 7.12:1      | 8.14:1     |
| Text on a hover or selected fill | 12.76:1 | 15.38:1 | 4.50:1      | 5.20:1     |
| Focus ring                       | 4.02:1  | 6.00:1  | 4.02:1      | 6.00:1     |
| Control border                   | 4.45:1  | 4.98:1  | 5.99:1      | 5.87:1     |
| Lines                            | 1.18:1  | 1.13:1  | 3.50:1      | 4.50:1     |
| Hover and selected fills         | 1.12:1  | 1.05:1  | 3.13:1      | 3.07:1     |
| Primary button text              | 5.33:1  | 6.14:1  | 5.33:1      | 6.14:1     |
| Checked task box                 | 5.16:1  | 6.00:1  | 5.16:1      | 6.00:1     |
| Tick on a checked task           | 5.33:1  | 6.14:1  | 5.33:1      | 6.14:1     |
| Selected text                    | 13.10:1 | 13.79:1 | 13.10:1     | 13.79:1    |
| Text on a find match             | 13.83:1 | 4.73:1  | 13.83:1     | 4.73:1     |

| Ocean                            | Light   | Dark    | Light, More | Dark, More |
| -------------------------------- | ------- | ------- | ----------- | ---------- |
| Text                             | 16.21:1 | 13.91:1 | 16.21:1     | 13.91:1    |
| Muted text                       | 6.00:1  | 8.26:1  | 9.53:1      | 8.28:1     |
| Secondary text                   | 8.39:1  | 8.83:1  | 8.39:1      | 8.83:1     |
| Faint text                       | 2.92:1  | 4.56:1  | 7.79:1      | 7.11:1     |
| Text on a hover or selected fill | 14.16:1 | 12.65:1 | 4.84:1      | 4.61:1     |
| Focus ring                       | 4.58:1  | 9.74:1  | 4.58:1      | 9.74:1     |
| Control border                   | 4.32:1  | 4.38:1  | 5.94:1      | 5.61:1     |
| Lines                            | 1.16:1  | 1.21:1  | 3.86:1      | 4.44:1     |
| Hover and selected fills         | 1.10:1  | 1.09:1  | 3.07:1      | 3.11:1     |
| Primary button text              | 5.43:1  | 10.54:1 | 5.43:1      | 10.54:1    |
| Checked task box                 | 5.32:1  | 9.74:1  | 5.32:1      | 9.74:1     |
| Tick on a checked task           | 5.43:1  | 10.54:1 | 5.43:1      | 10.54:1    |
| Selected text                    | 13.22:1 | 11.76:1 | 13.22:1     | 11.76:1    |
| Text on a find match             | 14.52:1 | 5.55:1  | 14.52:1     | 5.55:1     |

| Forest                           | Light   | Dark    | Light, More | Dark, More |
| -------------------------------- | ------- | ------- | ----------- | ---------- |
| Text                             | 16.24:1 | 14.56:1 | 16.24:1     | 14.56:1    |
| Muted text                       | 5.84:1  | 8.58:1  | 9.50:1      | 8.58:1     |
| Secondary text                   | 8.22:1  | 9.19:1  | 8.22:1      | 9.19:1     |
| Faint text                       | 2.94:1  | 4.38:1  | 7.74:1      | 7.33:1     |
| Text on a hover or selected fill | 14.08:1 | 12.53:1 | 4.87:1      | 4.59:1     |
| Focus ring                       | 5.04:1  | 9.50:1  | 5.04:1      | 9.50:1     |
| Control border                   | 4.25:1  | 4.63:1  | 5.86:1      | 5.67:1     |
| Lines                            | 1.16:1  | 1.22:1  | 3.83:1      | 4.46:1     |
| Hover and selected fills         | 1.10:1  | 1.10:1  | 3.06:1      | 3.10:1     |
| Primary button text              | 5.91:1  | 9.89:1  | 5.91:1      | 9.89:1     |
| Checked task box                 | 5.82:1  | 9.50:1  | 5.82:1      | 9.50:1     |
| Tick on a checked task           | 5.91:1  | 9.89:1  | 5.91:1      | 9.89:1     |
| Selected text                    | 12.55:1 | 9.89:1  | 12.55:1     | 9.89:1     |
| Text on a find match             | 14.09:1 | 5.06:1  | 14.09:1     | 5.06:1     |

| Ember                            | Light   | Dark    | Light, More | Dark, More |
| -------------------------------- | ------- | ------- | ----------- | ---------- |
| Text                             | 15.92:1 | 15.29:1 | 15.92:1     | 15.29:1    |
| Muted text                       | 5.85:1  | 9.04:1  | 9.40:1      | 8.90:1     |
| Secondary text                   | 8.22:1  | 9.65:1  | 8.22:1      | 9.65:1     |
| Faint text                       | 3.17:1  | 4.20:1  | 7.67:1      | 7.54:1     |
| Text on a hover or selected fill | 14.16:1 | 13.59:1 | 4.80:1      | 4.77:1     |
| Focus ring                       | 4.38:1  | 6.48:1  | 4.38:1      | 6.48:1     |
| Control border                   | 4.34:1  | 4.74:1  | 5.96:1      | 5.69:1     |
| Lines                            | 1.17:1  | 1.19:1  | 3.79:1      | 4.47:1     |
| Hover and selected fills         | 1.09:1  | 1.08:1  | 3.04:1      | 3.07:1     |
| Primary button text              | 5.29:1  | 6.83:1  | 5.29:1      | 6.83:1     |
| Checked task box                 | 5.19:1  | 6.48:1  | 5.19:1      | 6.48:1     |
| Tick on a checked task           | 5.29:1  | 6.83:1  | 5.29:1      | 6.83:1     |
| Selected text                    | 11.30:1 | 6.83:1  | 11.30:1     | 6.83:1     |
| Text on a find match             | 14.12:1 | 5.66:1  | 14.12:1     | 5.66:1     |

| Cappuccino                       | Light   | Dark    | Light, More | Dark, More |
| -------------------------------- | ------- | ------- | ----------- | ---------- |
| Text                             | 14.83:1 | 14.27:1 | 14.83:1     | 14.27:1    |
| Muted text                       | 5.59:1  | 8.39:1  | 8.94:1      | 8.42:1     |
| Secondary text                   | 7.84:1  | 9.03:1  | 7.84:1      | 9.03:1     |
| Faint text                       | 2.85:1  | 4.05:1  | 7.33:1      | 7.20:1     |
| Text on a hover or selected fill | 13.20:1 | 12.46:1 | 4.54:1      | 4.61:1     |
| Focus ring                       | 8.56:1  | 9.11:1  | 8.56:1      | 9.11:1     |
| Control border                   | 4.29:1  | 4.47:1  | 5.94:1      | 5.61:1     |
| Lines                            | 1.17:1  | 1.21:1  | 3.62:1      | 4.43:1     |
| Hover and selected fills         | 1.11:1  | 1.11:1  | 3.05:1      | 3.09:1     |
| Primary button text              | 11.21:1 | 9.30:1  | 11.21:1     | 9.30:1     |
| Checked task box                 | 10.62:1 | 9.11:1  | 10.62:1     | 9.11:1     |
| Tick on a checked task           | 11.21:1 | 9.30:1  | 11.21:1     | 9.30:1     |
| Selected text                    | 10.61:1 | 9.60:1  | 10.61:1     | 9.60:1     |
| Text on a find match             | 11.87:1 | 7.77:1  | 11.87:1     | 7.77:1     |

## Typefaces

| Family            | Role                                                               | License     | Fallback                              |
| ----------------- | ------------------------------------------------------------------ | ----------- | ------------------------------------- |
| Schibsted Grotesk | Brand: the wordmark and display lines on brand surfaces.           | SIL OFL 1.1 | Inter SemiBold.                       |
| Inter             | Everything else on brand surfaces: body, captions, interface text. | SIL OFL 1.1 | Segoe UI, then the system sans-serif. |

Schibsted Grotesk was drawn for a news publisher: sturdy at display sizes, with a pointed `v` and flat-cut terminals that match the mark. It is bundled under `assets/fonts/`. Inter is the Coden family's interface typeface. The application bundles Inter, the variable version from `@fontsource-variable/inter`, as its interface face, so text looks the same on every system and at the 12 to 13 px the shell is mostly set in, where Inter was drawn to stay clear. It falls back to Segoe UI, then the system sans-serif. Schibsted Grotesk stays off the interface: the wordmark there is the logo's own drawing.

Type scale for brand surfaces:

| Level   | Family            | Size / line height | Weight | Tracking |
| ------- | ----------------- | ------------------ | ------ | -------- |
| Display | Schibsted Grotesk | 48 / 1.05          | 600    | −0.02 em |
| H1      | Schibsted Grotesk | 32 / 1.15          | 600    | −0.01 em |
| H2      | Inter             | 22 / 1.3           | 600    | 0        |
| Body    | Inter             | 16 / 1.55          | 400    | 0        |
| Small   | Inter             | 13 / 1.4           | 500    | 0        |

Rejected brand typefaces:

| Typeface            | Why it lost                                                                 |
| ------------------- | --------------------------------------------------------------------------- |
| Outfit              | Haku's brand typeface; two sibling products would share one wordmark style. |
| Bricolage Grotesque | Its quirks compete with the mark, and it is widely used at the moment.      |
| Geologica, Sora     | Wide and soft; the round `v` and `a` fight the mark's flat cuts.            |
| Instrument Serif    | An italic serif reads as an editorial product.                              |
| Inter alone         | Sets the wordmark in the interface's own face, with nothing of its own.     |

## Graphic element

**The horizon.** One Daylight bar with the mark's slanted ends, three times as wide as it is tall or wider, placed once in a layout at the thing to look at: above a headline, or at the top edge. It is the mark's bar let out of the V, and it makes a layout recognizable without the logo. Use it once per layout, never as a divider or a list bullet, and never beside the logo at the same size.

## Motion

The logo moves the way the brand idea reads: the opening appears, then the view through it. Motion is short, plays once except in the loader, and never stands between a person and what they asked for.

The bar is never stretched or squeezed. It moves only inside a clip shaped like the opening, with its sides parallel to the arms, so its slanted ends keep the arms' angle and its gaps stay even on every frame. Scaling it, even for a moment, makes the angles and gaps wrong until it stops.

### Entrance

The entrance plays once, where the logo first appears. There are two, one for each kind of surface.

**Single stroke**, 2.4 s, for brand surfaces: a website's first view, the opening of a video, a launch post, and the app's start screen when it is the first view in a run, where the logo writes itself at twice its size in the middle of the window and then settles into its place. The V comes alone. A Daylight stroke leaves its opening and writes **ista** in one line, like a highlighter, with each letter appearing as the stroke passes over it. It sweeps back along the horizon line and docks in the V as the bar, which settles with a 1.5-unit dip that the V shares.

| Part   | Movement                                                    | Start    | Ends     |
| ------ | ----------------------------------------------------------- | -------- | -------- |
| V      | Fades in and rises 6 units into place                       | 0 ms     | 420 ms   |
| Stroke | Leaves the opening and writes `i`, `s`, `t`, `a`            | 320 ms   | 1,560 ms |
| Stroke | Returns along the horizon line into the opening             | 1,560 ms | 1,960 ms |
| Bar    | Replaces the stroke; the bar and V dip 1.5 units and return | 1,940 ms | 2,300 ms |

**The opening**, 1.4 s, for an in-app place where a person is waiting to start work and Single stroke would be too long, such as the start screen after a workspace closes: the arms draw down to the point, the bar rises up the opening and widens with it into place, and the letters slide out from behind the right arm.

| Part    | Movement                                                                    | Start  | Duration |
| ------- | --------------------------------------------------------------------------- | ------ | -------- |
| Arms    | Drawn from the top down to the point                                        | 0 ms   | 520 ms   |
| Bar     | Rises 22 units into place inside the opening                                | 380 ms | 620 ms   |
| Letters | Slide 40 units out from behind the right arm, one after another 55 ms apart | 640 ms | 560 ms   |

The mark alone plays the first two rows and ends at 1 s. Movements ease out on `cubic-bezier(0.2, 0, 0, 1)`: they start fast and settle. The bar rises rather than sliding in from a side, because a horizon appears as an opening clears, and a bar moving sideways reads as a progress bar.

### Loop

**Sunrise**, the loader: light rises from the point and widens with the opening until it is the bar, holds, and fades, every 1.8 s. The V never moves, so the mark stays recognizable at any frame. It is for a wait that fills an area, such as opening a folder; a wait inside a control or a list row keeps the interface's spinner. It shows nothing for its first 300 ms, then fades in, so a short wait does not flash.

### Rules

- **Reduced motion.** When the person has asked for reduced motion, the entrance shows its last frame at once, and the loader's bar pulses between full and 35% opacity in place, since it still has to show that something is happening.
- **One at a time.** One animated logo per view. The logo does not move again once it has entered, except for the start screen's settle into place, which ends its entrance and plays once with it.
- **No new movements.** No bounce, spin, flip, or 3D. The bar leaves the V only as the stroke in Single stroke, which ends with it back in place; it is never recoloured.
- **Colour.** Animated files follow the same versions as the still ones, and the in-app logo and loader take Daylight deep on bright grounds and Daylight on dark ones.

## Not decided

- **Voice, tagline, and messaging.** Interface text follows the [documentation guidelines](documentation.md); there is no marketing voice yet.
- **Themes.** How Daylight becomes an interface theme, and which tokens it sets, belongs to a specification that does not exist yet.
