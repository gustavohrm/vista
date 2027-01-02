import type { ClipboardContent, CopiedCells } from "../../../domain/table";

/**
 * Puts copied cells on the clipboard for the Edit menu's Copy and Cut, as text and HTML where the
 * browser takes both. The keys go through the copy event instead, which needs no permission.
 *
 * @returns Whether the clipboard took them.
 */
export async function writeCellsToClipboard(copied: CopiedCells): Promise<boolean> {
  try {
    if (typeof ClipboardItem !== "undefined" && typeof navigator.clipboard.write === "function") {
      await navigator.clipboard.write([
        new ClipboardItem({
          "text/plain": new Blob([copied.text], { type: "text/plain" }),
          "text/html": new Blob([copied.html], { type: "text/html" }),
        }),
      ]);
    } else {
      await navigator.clipboard.writeText(copied.text);
    }
    return true;
  } catch (err) {
    console.error("Failed to write the clipboard:", err);
    return false;
  }
}

/**
 * Reads the clipboard for the Edit menu's Paste: its HTML, where a table copied from another app
 * keeps its cells, and its text.
 *
 * @returns What it holds, or null when the browser refused to read it.
 */
export async function readClipboardCells(): Promise<ClipboardContent | null> {
  try {
    if (typeof navigator.clipboard.read !== "function") {
      return { text: await navigator.clipboard.readText() };
    }
    const content: ClipboardContent = { text: "" };
    for (const item of await navigator.clipboard.read()) {
      // oxlint-disable-next-line no-await-in-loop -- a clipboard holds one item in practice; its types are read in turn
      const [text, html] = await Promise.all([
        item.types.includes("text/plain") ? item.getType("text/plain").then((blob) => blob.text()) : null,
        item.types.includes("text/html") ? item.getType("text/html").then((blob) => blob.text()) : null,
      ]);
      content.text ||= text ?? "";
      content.html ??= html ?? undefined;
    }
    return content;
  } catch (err) {
    console.error("Failed to read the clipboard:", err);
    return null;
  }
}
