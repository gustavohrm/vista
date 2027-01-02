---
title: Workspaces
description: Group one or several folders into a workspace, switch between workspaces, and choose where Vista keeps a workspace's details.
order: 2
---

# Workspaces

A workspace is one or more folders, with a name, an icon, a colour, and the tabs you had open. Every folder you open in Vista belongs to a workspace, so there is nothing to set up first. Your files stay where they are.

## Open a folder

Choose **Open Folder…** on the start screen or in the workspace switcher, and pick a folder.

- If you already have a workspace that is exactly that folder, Vista opens it. Opening the same folder twice never makes a second workspace.
- Otherwise, Vista makes a new workspace holding just that folder, named after it, and opens it.

To start a second workspace from a folder that already has one, use **New Workspace…** in Settings, described below.

## Add more folders

A workspace can hold several folders, such as a `notes` folder and a `projects` folder kept in different places. To add one, choose **Add Folder to Workspace** in the explorer's header, and pick the folder. Each folder shows as its own top-level row in the explorer.

Some rules apply:

- **Folders can't overlap.** You can't add a folder that is inside a folder already in the workspace, or one that contains it. The same file would show twice, and saving it in one tab could overwrite changes made in the other.
- **A folder can be in several workspaces.** A shared `notes` folder can be part of both a Work and a Personal workspace. Each workspace keeps its own tabs.
- **Files stay in their folder.** Vista can rename a file, but can't move it from one workspace folder to another. Use your system's file manager for that; Vista picks up the change when you come back to it.

To take a folder out, right-click its top-level row and choose **Remove Folder from Workspace**. The folder and its files are not changed.

## Switch workspaces

The workspace switcher, at the top left of the title bar, shows the current workspace. Click it to see your recent workspaces, and type to search every workspace by name. Case and accents don't matter, so `programacao` finds `Programação`. Use the arrow keys and Enter to choose one.

The window shows one workspace at a time. Switching closes the current workspace's tabs, after asking about unsaved changes, and opens the other workspace with the tabs it had.

**Close Workspace**, in the same menu, closes the tabs and returns to the start screen. The workspace is not forgotten; it just won't reopen at the next start.

## Recent workspaces

The switcher and the start screen both list your five most recently opened workspaces, newest first.

To take one off the list, click the X at the end of its row, or press `Shift + Delete` on the highlighted row in the switcher. This only hides it from Recent. It comes back the next time you open it, and you can still find it by typing its name.

## Manage workspaces in Settings

Settings lists every workspace in its **Workspaces** group, sorted by name. Open Settings with the gear in the left rail, or with `Ctrl + ,`. In the switcher, each workspace's row also has a **Settings** button that goes straight to its page.

At the top of the group:

- **New Workspace** asks for a folder and makes a new workspace from it, even when that folder already belongs to another workspace. It does not open the new workspace; choose **Open** on its page when you are ready.
- **Search Workspaces** filters the list by name.

When there are more than eight workspaces, **See All** lists them all.

A workspace's page holds:

- **Name**, up to 80 characters.
- **Icon** and **Colour**. The last colour swatch opens your system's colour picker.
- **Folders**, where you can add or remove folders.
- **Where its details are kept**, described below.
- **Settings**, where the workspace can set its own word wrap, line numbers, minimap, Vim mode, largest file to open, and front matter display. Change one and it says **Set for this workspace**; the button beside it, **Use Vista's Setting**, goes back to Vista's value. Every other setting follows Vista's. While the workspace is open, the editor's gear menu, `Alt + Z`, and the command palette change its own value for a setting it sets.
- **Delete**, on the **Delete workspace** row, which makes Vista forget the workspace and its tabs. Your folders and files are not changed.

Changes apply at once, whether or not the workspace is open.

## Where a workspace's details are kept

A workspace's name, icon, colour, list of folders, and the settings it sets for itself can be kept in one of two places. You choose on its page, under **Where its details are kept**.

- **On this device.** The default. Vista keeps the details in its own storage, and writes nothing into your folders.
- **In the folder**, the choice shown with the folder's name, as **In notes/.vista**. Vista writes the details to a file named `workspace.json` in a `.vista` folder inside the workspace's first folder. The details then travel with the folder: if a sync service or git carries the folder to another computer, opening it there in Vista opens the same workspace, with its other folders. Your open tabs are never written to this file; they stay on each device.

The explorer hides the `.vista` folder. If you switch a workspace back to **On this device**, Vista asks, then deletes that file, and the `.vista` folder too if it is left empty. Deleting a workspace leaves the file in place, so opening the folder again brings the workspace back.

Vista never overwrites a `.vista/workspace.json` it can't read, such as one written by a newer version. It opens the folder as a plain workspace instead and leaves the file as it is.

## What Vista remembers

Between sessions, Vista remembers:

- every workspace, its folders, and its details;
- each workspace's open tabs, their order, the active tab, each tab's view, and which folders were expanded in the explorer;
- the workspace you used last.

Unsaved changes are not remembered. Vista asks about them before you leave a workspace or close the window.

When Vista starts, it reopens the last workspace if it can reach every folder without asking. Otherwise it shows the start screen with your recent workspaces. If a file from your last session no longer exists, its tab is dropped and Vista says so.

### In the browser

Chrome and Edge remember a folder, but unless you allowed access on every visit, they ask for permission again when Vista reopens it. A recent workspace that needs it says `Click to allow access`; click it and allow access in the browser's prompt. Vista never asks on its own when it starts.

In browsers other than Chrome and Edge, a folder is opened only until you close the page, so its workspace is not remembered, and it can't be added to a workspace that is.

### Folders that moved

If a folder was moved, renamed, or deleted, it stays in its workspace and its row in the explorer says what happened. Choose **Remove Folder from Workspace**, or, for a folder listed in the workspace's own file, **Locate…** to point Vista to it. The workspace's other folders keep working.
