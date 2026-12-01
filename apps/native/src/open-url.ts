import { openUrl as openWithSystem } from "@tauri-apps/plugin-opener";

/** The schemes a link may open: a web page in the browser, or an address in the mail app. */
const OPENABLE_SCHEMES = new Set(["http:", "https:", "mailto:"]);

/**
 * Opens a web or mail address with the system's default app. Any other scheme, such as `file:` or a
 * custom app's, is refused here and by the capability, since a link in a document could otherwise run
 * a program on the user's machine.
 *
 * @param url - An absolute `http:`, `https:`, or `mailto:` address.
 * @throws If the address is not absolute or has another scheme, or the system cannot open it.
 */
export async function openUrl(url: string): Promise<void> {
  let scheme: string | null = null;
  try {
    scheme = new URL(url).protocol;
  } catch {
    // Not an absolute address, so it names nothing to open.
  }
  if (scheme === null || !OPENABLE_SCHEMES.has(scheme)) {
    throw new Error("Only web and mail addresses can be opened.");
  }
  await openWithSystem(url);
}
