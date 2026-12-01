// The site's English text, the source the other languages translate. `{name}` placeholders are filled by
// `fill()` in `./index.ts`, and the dictionary tests hold each translation to these keys and placeholders.
const en = {
  shell: {
    skipToContent: "Skip to content",
    home: "Vista home",
    primaryNav: "Main",
    download: "Download",
    docs: "Docs",
    changelog: "Changelog",
    openApp: "Open Vista",
    language: "Language",
    menu: "Menu",
  },
  footer: {
    product: "Product",
    docs: "Docs",
    project: "Project",
    openApp: "Open Vista in the browser",
    download: "Download for desktop",
    changelog: "Changelog",
    source: "Source code",
    issues: "Report a problem",
    license: "Apache 2.0 license",
    madeBy: "Made by Coden. Vista is open source.",
  },
  landing: {
    title: "Vista: your files are the view",
    description:
      "Vista opens a folder you already have and shows what is in it: Markdown as documents, CSV as tables. Free, open source, for the browser, Windows, and Linux.",
    heading: "Your files are the view.",
    lead: "Vista opens a folder you already have and shows what's in it: Markdown as documents, CSV as tables. Close it, and every file is exactly where it was.",
    openApp: "Open Vista",
    openAppNote: "In Chrome or Edge. Nothing to install.",
    download: "Download for desktop",
    downloadNote: "Windows and Linux.",
    heroAlt:
      "Vista with a workspace open: the file tree on the left, and a Markdown note about planning a trip shown as a document.",
    ownershipHeading: "Your notes stay yours.",
    ownership: [
      {
        title: "Ordinary files, in your folders.",
        text: "Vista reads and writes the files in the folders you pick, as the files they are. It keeps no database and converts nothing to a format of its own.",
      },
      {
        title: "Nothing leaves your computer.",
        text: "There is no account and no cloud. Your files are never sent anywhere. The desktop app checks for updates only when you ask, or at startup if you turn that on.",
      },
      {
        title: "Open them anywhere.",
        text: "Every file opens in any other program: a text editor, a spreadsheet, Git, or the next app you try. Close Vista and nothing is left behind to export.",
      },
    ],
    viewsHeading: "One file, two views.",
    viewsLead:
      "Switch any Markdown file between the document and its raw text. Both are the same file on disk, so what you write in one is there in the other.",
    viewsRawLabel: "On disk",
    viewsRenderedLabel: "In Vista",
    viewsRenderedAlt: "The same note shown by Vista as a document, with its headings, checklist, and table rendered.",
    featuresHeading: "Everything in the folder, in one place.",
    features: [
      {
        title: "Markdown as documents",
        text: "Headings, lists, checklists, tables, and images, edited as a document. Vista saves when you ask and warns you before overwriting a file that changed on disk.",
        alt: "A Markdown document open in Vista with a heading, a checklist, and a table.",
      },
      {
        title: "CSV as tables",
        text: "A spreadsheet kept or exported as CSV opens as a table you can read and edit, and stays a CSV file.",
        alt: "A CSV file of a reading list shown by Vista as a table.",
      },
      {
        title: "Search every folder",
        text: "Find text across the workspace, narrow it by folder, file type, date, or size, and replace it across files.",
        alt: "Vista's Search view listing matches for a word across several notes.",
      },
      {
        title: "Several folders, one workspace",
        text: "Keep your notes, a project, and a shared drive side by side, and switch between workspaces from the title bar.",
        alt: "Vista's workspace switcher listing several workspaces.",
      },
    ],
    personalHeading: "Set it up your way.",
    personal: [
      {
        title: "Themes",
        text: "Seven themes, each light and dark, with settings for contrast and motion, or follow your system.",
      },
      {
        title: "Your language",
        text: "English, Português (Brasil), and Español, with dates and numbers to match.",
      },
      {
        title: "Keyboard shortcuts",
        text: "Give any command one or more keys of your own, or reset them.",
      },
    ],
    personalAlt: "Vista's Settings, open on Appearance, with the theme choices shown as previews.",
    closingHeading: "Open a folder and see.",
    closingLead: "Vista is free and open source. Start in the browser, or install it on Windows or Linux.",
  },
  download: {
    title: "Download Vista",
    description: "Download Vista for Windows or Linux, or open it in the browser with nothing to install.",
    heading: "Download Vista",
    lead: "The desktop app remembers the folders you open, saves files in place, and updates itself.",
    version: "Version {version}, released {date}.",
    whatsNew: "What's new",
    windowsTitle: "Windows",
    windowsText: "Windows 10 and 11, 64-bit, through an installer.",
    windowsAction: "Download for Windows",
    linuxTitle: "Linux",
    linuxText: "64-bit x86 (x86_64). Pick the package your distribution installs.",
    appImage: "AppImage",
    appImageNote: "Runs on most distributions without installing.",
    deb: ".deb",
    debNote: "Debian, Ubuntu, and Linux Mint.",
    rpm: ".rpm",
    rpmNote: "Fedora, openSUSE, and Red Hat Enterprise Linux.",
    browserTitle: "In the browser",
    browserText:
      "Desktop Chrome and Edge open and save folders directly. Other browsers open a folder to read, and download a copy of a file when you save it.",
    browserAction: "Open Vista",
    macTitle: "Not available yet",
    macText:
      "There is no build for macOS, Android, or iOS yet. On a Mac, Vista runs in Chrome or Edge in the meantime.",
    updatesHeading: "Updates",
    updatesText:
      "The desktop app checks for a new version when you ask in Settings, or at startup if you turn that on, and installs it only when its signature matches Vista's.",
  },
  docs: {
    title: "Docs",
    description:
      "Guides to Vista: opening folders, workspaces, files and views, search, shortcuts, settings, and privacy.",
    heading: "Vista docs",
    lead: "How to open your folders in Vista and get around them, and what Vista does with your files.",
    guides: "Guides",
    browse: "Browse the docs",
    onThisPage: "On this page",
    untranslated: "This page has not been translated yet, so it is shown in English.",
    latestRelease: "Latest release",
    allReleases: "All releases",
  },
  changelog: {
    title: "Changelog",
    description: "What each version of Vista added, changed, and fixed, newest first.",
    heading: "Changelog",
    lead: "What each version of Vista added, changed, and fixed, newest first.",
    released: "Released {date}",
    versionTitle: "Vista {version}",
    newer: "Newer: {version}",
    older: "Older: {version}",
    all: "All releases",
    untranslated: "This release's notes have not been translated, so they are shown in English.",
    sections: {
      Added: "Added",
      Changed: "Changed",
      Deprecated: "Deprecated",
      Removed: "Removed",
      Fixed: "Fixed",
      Security: "Security",
    },
  },
  notFound: {
    title: "Page not found",
    heading: "Page not found",
    lead: "There is nothing at this address. If you followed an old link to the app, it now lives at its own address.",
    openApp: "Open Vista",
    home: "Go to the home page",
    docs: "Read the docs",
  },
};

export default en;

/** The shape every language's site text has: English's. */
export type SiteMessages = typeof en;
