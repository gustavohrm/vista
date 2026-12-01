---
title: Get started
description: Open Vista in the browser or install the desktop app, open a folder, and find your way around the window.
order: 1
---

# Get started

Vista opens a folder you already have and shows what is in it. Markdown files show as formatted documents, CSV files as tables, and plain text as text. Your files stay where they are, and Vista changes them only when you ask, such as when you save or confirm **Replace All** in search.

## Choose where to run Vista

Vista runs in two places. Both have the same interface.

- **In the browser.** Open [the web app](/app/) in current Chrome or Edge on a desktop computer. Nothing to install.
- **As a desktop app.** Get the installer from [the download page](/download/). Windows has an installer. Linux on x86_64 has an AppImage, a `.deb`, and an `.rpm` package. There is no macOS build. When you open the web app in Chrome or Edge on Windows or Linux, a download button for your system sits in the left rail and on the start screen.

The installers are not signed with an operating-system certificate, so Windows SmartScreen may warn you the first time you run one.

### What differs between them

|                                                      | Desktop app | Chrome or Edge            | Other browsers                    |
| ---------------------------------------------------- | ----------- | ------------------------- | --------------------------------- |
| Opens a folder                                       | Yes         | Yes                       | Yes                               |
| Saves into the file                                  | Yes         | Yes, after you allow it   | No, saving downloads a copy       |
| Remembers folders                                    | Yes         | Yes, with your permission | No, only until you close the page |
| Replace across files                                 | Yes         | Yes                       | No                                |
| Copy a file's full path, show it in the file manager | Yes         | No                        | No                                |

Chrome and Edge let a web page read and write a folder you pick, through a browser feature called the File System Access API. Other browsers, such as Firefox and Safari, can only hand Vista a copy of the folder's files. Vista still opens it, and says once that saving will download a copy instead of writing in place. Mobile browsers are not supported.

## Open a folder

The first screen is the start screen. Choose **Open Folder…** and pick a folder in your system's picker.

In Chrome and Edge, the browser asks whether Vista may view the folder. It asks again, separately, the first time you save, because saving needs permission to edit files. The desktop app asks nothing beyond the picker.

The folder becomes a workspace named after it. A workspace is one or more folders that Vista remembers, with the tabs you had open. [Workspaces](/docs/workspaces/) explains how to add more folders and switch between workspaces.

## The window

With a folder open, the window has these parts:

- **The title bar.** On the left, the workspace switcher shows the current workspace and opens the others. In the middle, **Go to file** finds any file by name. Press `Ctrl + P` for the same thing.
- **The left rail.** **Explorer** shows your files. **Search** searches inside every file of the workspace, as [Search the workspace](/docs/search/) describes. **Graph** is not available yet. The gear at the bottom opens **Settings**.
- **The explorer.** Every folder of the workspace, as a tree. Click a file to open it. Right-click a file or folder for more actions, such as **Rename** and **Delete**. Drag its right edge to make it wider or narrower.
- **Tabs.** Each file you open gets a tab. A dot in a tab means it has unsaved changes.
- **The document.** The open file. At the right end of the tabs row, a switch changes how the file is shown, such as **Rich text** or **Raw** for Markdown. [Files and views](/docs/files-and-views/) describes each format.
- **The status bar.** Below the document: where you are in the file, and facts about it, such as its line count, size, and, for Markdown, its word count.

`Ctrl + Shift + P` opens the list of every command, with its keyboard shortcut.

On a narrow window, the explorer becomes a panel over the document. Open it from the title bar.

## Save

Vista saves only when you ask. Press `Ctrl + S`, or choose **Save** in the command list, to write the active tab to its file. **Save All** saves every tab with changes.

Nothing is saved in the background. If you close a tab or switch workspaces while a tab has unsaved changes, Vista asks first, with **Save**, **Don't Save**, and **Cancel**. The desktop app asks the same way when you close its window. In the browser, closing the tab or window shows the browser's own warning instead, which can only leave or stay, so save first.

If another program changed the file since Vista read it, saving asks before overwriting it.

## Next steps

- [Workspaces](/docs/workspaces/): more folders, switching, and what Vista remembers.
- [Files and views](/docs/files-and-views/): the formats and how to create, rename, and delete files.
- [Search the workspace](/docs/search/): find and replace across files.
- [Your files and privacy](/docs/your-files-and-privacy/): what Vista reads, writes, and keeps.
