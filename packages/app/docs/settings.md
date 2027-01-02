---
title: Settings
description: What each section of Vista's Settings does, from appearance and language to the editor, file size limit, updates, and About.
order: 6
---

# Settings

Settings holds every option Vista has. Open it with the gear at the bottom of the left rail, or with `Ctrl + ,`. On the start screen, choose **Settings**. Settings takes the document's place; your tabs stay as they were. Close it with the gear, the close button in its header, or Escape.

The sections are in two groups. **Workspaces** lists your workspaces, each with its own page. The sections under **Vista** apply in every workspace, except where a workspace sets its own value on its page. Every change applies at once.

## Workspaces

Each workspace's page edits its name, icon, colour, and folders, chooses where its details are kept, and deletes it. **New Workspace** and **Search Workspaces** sit beside the group's name. [Workspaces](/docs/workspaces/) explains each of these.

## Appearance

Appearance has four choices.

- **Scheme**: light or dark. **System** follows your operating system and changes when it does. It is the default.
- **Theme**: the interface's colours. Choose from Daylight, the default, Neutral, Midnight, Ocean, Forest, Ember, and Cappuccino. Each theme has a light and a dark version, and the scheme picks which one shows.
- **Contrast**: **Standard** or **More**. **More** makes faint text, lines, and borders stronger.
- **Motion**: **All**, **Reduced**, or **None**. **Reduced** keeps fades and removes movement such as sliding and growing. **None** removes every animation.

Contrast and Motion each have a **Match system** button, on by default, that follows your operating system's setting. It shows a check while it is on. Choosing a card turns it off. Your system's high-contrast mode always applies, whatever Contrast says.

## Language

Vista is available in English, Português (Brasil), and Español. Each language is listed in its own name.

**System**, the default, uses your operating system's or browser's language when it is one of the three, and English otherwise. It shows which language it picked, as in `System (English)`. Choosing a language keeps it until you choose **System** again.

Menus, messages, and the What's New notes are translated. Filter keys in search, such as `in:` and `modified:`, stay in English in every language, so a query you share works for anyone.

## Editor

These settings change the raw editor:

- **Line numbers**, on by default.
- **Word wrap**, on by default. It breaks long lines at the window's edge instead of scrolling sideways. `Alt + Z` switches it.
- **Minimap**, off by default. It shows an outline of the whole file beside it.
- **Vim mode**, off by default. It lets you edit with Vim's keys and modes.

While the raw view shows, the gear at the right end of the tabs row has the same four switches, so you can see the change on the document.

## Files

**Largest file to open (MB)** is the size limit for opening a file. Vista doesn't open a larger file, and search skips it. The default is 10 MB; enter a whole number from 1 to 512. Raise it for a folder of large exports, or lower it to keep a slow computer responsive.

**Front matter in rich text** sets how the rich text view treats frontmatter, the block of fields between `---` lines at the start of a Markdown note. **Properties**, the default, shows its fields above the text, where you can edit them. **Hidden** shows only the text. **Open raw** opens those notes in the **Raw** view. Whichever you choose, rich text writes the block back exactly as it was, apart from fields you edit in its properties.

## Keyboard Shortcuts

Every command with its keys, which you can add, remove, and reset. [Keyboard shortcuts](/docs/keyboard-shortcuts/) describes how.

## About

About shows Vista's version and whether it is running in the browser or the desktop app. It links to these docs, the source code on GitHub, the download page, and the license. **Changelog** shows the changes in this version. The [changelog](/docs/changelog/) lists every version.

### Updates in the desktop app

The desktop app has two update controls in About:

- **Check for Updates** asks vista.coden.dev for a newer version now, and says what it found.
- **Check at startup**, off by default, asks each time Vista starts. Until you turn it on, Vista doesn't check for updates on its own.

When a check at startup finds a new version, a small **Update to** notice appears at the right end of the title bar. It doesn't interrupt your work. The new version is also listed first under **Updates** in About, with its release date, a **Changelog** button for its changes, and **Install**. Choose the notice, **Install**, or **Check for Updates** to see the offer, then **Install and Restart** or **Later**. Vista asks about unsaved changes before it restarts. The notice's close button hides it until a newer version comes out.

A new version installs only when you accept it, and only if its signature matches the one Vista expects.

The browser version has no update controls. It is the version the site serves when you load the page.

## Where settings are kept

Settings are kept on your device: in the browser's storage for the web app, and in the app's own data for the desktop app. The two keep separate settings. Your workspace folders hold none of them, except the settings a workspace sets for itself when you keep its details in the folder. See [Your files and privacy](/docs/your-files-and-privacy/).
