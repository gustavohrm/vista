---
title: Your files and privacy
description: What Vista reads and writes in your folders, what it keeps on your device, and what goes over the network.
order: 7
---

# Your files and privacy

Vista works on folders you already have. It has no account, no database of its own, and no copy of your notes anywhere else. This page lists what it reads, what it writes, what it keeps, and what goes over the network.

## What Vista reads

Vista reads only the folders you pick, and everything inside them.

- **In Chrome and Edge**, the browser asks you to allow access to each folder. Vista first asks to view the folder, and asks to edit files the first time you save.
- **In the desktop app**, picking a folder in the system's picker gives Vista access to it. The app keeps that access for the folders you picked, so it can reopen them after a restart, and has no access to anything else on your computer besides the folder where it keeps its own settings.
- **In other browsers**, you hand Vista a copy of the folder's files, which it holds in the page until you close it.

Vista reads a file to show it, and reads every Markdown, CSV, and plain text file in the workspace to search them. What search learns is kept in memory only and is gone when Vista closes.

A workspace's details can name other folders, as [Workspaces](/docs/workspaces/) describes. Opening such a workspace never gives Vista access to a folder by itself: in the browser you pick each one, and the desktop app opens only folders you already picked.

## What Vista writes

Vista changes your files only when you ask it to:

- **Saving** writes the file you save. Nothing is saved automatically.
- **Replace All** in search writes each file it changes, after you confirm.
- **New File**, **New Folder**, **Rename**, and **Delete** in the explorer do what they say. Deleting is permanent; nothing goes to your system's trash.
- **Pasting or dropping an image** into a note saves the image at once, in a folder named `assets` beside the note. The note itself is written only when you save it.
- **Workspace details** kept in the folder are written to `.vista/workspace.json` in the workspace's first folder. Vista rewrites that file whenever you change the workspace, such as its name, its folders, or the settings it sets for itself. [Workspaces](/docs/workspaces/) describes this choice.

Before writing over any other file, Vista checks whether another program changed it since Vista read it, and asks you first if it did.

### How a save writes a file

A save replaces the file only once the new version is complete, so a crash or a full disk leaves the old version intact. The one exception is a file that is a symbolic link, in the desktop app: Vista writes through the link into the file it points to, in place, so a crash or a full disk while saving can leave that file incomplete.

- **The desktop app** writes the new version to a temporary file beside the original, named after it with `.vista-save-` and a code added, then puts it in the original's place. The temporary file is removed if that fails. Because the saved file is a new file, on Windows, permissions set on that one file, rather than on its folder, are not kept.
- **Chrome and Edge** write the new version through the browser, which puts it in place when the write finishes.
- **Other browsers** can't write to your folder. Saving downloads a copy of the file instead, as the browser downloads any file.

### Vista's own file

By default, Vista writes nothing of its own into your folders. The one exception is a workspace whose details you choose to keep **In the folder**: Vista then writes the workspace's name, icon, colour, the settings it sets for itself, and the locations of its other folders to `.vista/workspace.json` in its first folder, so the workspace travels with the folder. It never writes your open tabs or Vista's own settings there. Choosing **On this device** again deletes that file, after asking.

## What Vista keeps on your device

Vista keeps a few things of its own, outside your folders:

- your workspaces: their names, icons, colours, and which folders they hold;
- how to reach each folder: the folder's location on disk in the desktop app, or the browser's permission record for it in Chrome and Edge;
- each workspace's open tabs, the view of each, and which folders were expanded;
- how each CSV table looks: its alignment, column widths, and wrapped columns;
- your settings, theme, language, and keyboard shortcuts.

The web app keeps these in the browser's storage for vista.coden.dev, and the desktop app in its own app data. The two don't share anything. Clearing the site's data in the browser makes the web app forget them; your folders and files are not affected.

Unsaved changes live only in the open window. Vista asks about them before closing a tab, a workspace, or the window.

## What goes over the network

Your notes and documents never leave your device through Vista.

- **The web app** is loaded from vista.coden.dev, like any web page. After that, it reads and writes your folders on your computer.
- **Images from the web.** In the browser, a Markdown document that shows an image from an `https` address loads it from that address, as any web page would. The desktop app doesn't load images from the web.
- **Updates in the desktop app.** The app asks vista.coden.dev for a newer version when you choose **Check for Updates**, and at each start only if you turned on **Check at startup**, which is off by default. It downloads a new version only when you accept it, and installs it only if its signature matches.

The desktop app makes no other network requests.

## Your files stay ordinary files

Vista has no format of its own. A Markdown note is a `.md` file, a table is a `.csv` file, and a text file is a `.txt` file, in the folders where you keep them. Any other program can open, edit, sync, or back them up while Vista is open or after you stop using it. When another program changes a file you have open, Vista picks up the change, as [Files and views](/docs/files-and-views/) describes.

The explorer hides some folders, such as `.git` and `node_modules`, to keep the tree readable. Vista doesn't change them, but deleting a folder deletes everything in it, these hidden folders included.

One thing to know when editing Markdown in the rich text view: saving can rewrite some formatting in the blocks you edited without changing its meaning, such as the spaces that line up a table's columns. The rest of the note stays as it was. The raw view keeps your characters exactly as you type them. A note's frontmatter, the fields between `---` lines at its start, is never rewritten by the rich text view, apart from the fields you edit in its properties.
