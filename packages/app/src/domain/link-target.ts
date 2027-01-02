import { decode, resolveWorkspacePath } from "./image-source";

/** What opening a link in a note does. */
export type LinkTarget =
  /** A web or mail address, which the host opens. */
  | { kind: "url"; url: string }
  /** A file in the workspace, by workspace-relative path, at the heading `fragment` names, if any. */
  | { kind: "file"; path: string; fragment: string | null }
  /** A heading in the same note. */
  | { kind: "heading"; fragment: string }
  /** Nothing Vista opens, such as a `file:` link or a path that climbs out of the workspace. */
  | { kind: "none" };

/**
 * Resolves a link's destination, as written in a note, to what opening it does. A path resolves as
 * an image's source does: from the note's folder, or from the workspace root when it starts with `/`.
 *
 * @param href - The destination as written.
 * @param documentPath - Workspace-relative path of the note.
 */
export function resolveLinkTarget(href: string, documentPath: string): LinkTarget {
  const destination = href.trim();
  if (/^(https?|mailto):/i.test(destination)) {
    return { kind: "url", url: destination };
  }
  // Any other scheme, Windows drive paths such as C:/, and another host without a scheme.
  if (/^[a-z][a-z\d+.-]*:/i.test(destination) || destination.startsWith("//")) {
    return { kind: "none" };
  }
  const hashAt = destination.indexOf("#");
  const fragment = hashAt === -1 ? null : decode(destination.slice(hashAt + 1));
  const written = (hashAt === -1 ? destination : destination.slice(0, hashAt)).replace(/\?.*$/, "");
  if (written === "") {
    return fragment ? { kind: "heading", fragment } : { kind: "none" };
  }
  const path = resolveWorkspacePath(written, documentPath);
  return path === null ? { kind: "none" } : { kind: "file", path, fragment: fragment || null };
}

/**
 * Names each heading's anchor as GitHub does, so a `#fragment` written for GitHub finds its heading:
 * lower case, punctuation dropped, each space a hyphen, and a repeated name numbered from `-1`.
 *
 * @param headings - The headings' text, in the note's order.
 * @returns One anchor per heading, in the same order.
 */
export function headingSlugs(headings: readonly string[]): string[] {
  const counts = new Map<string, number>();
  return headings.map((text) => {
    const base = text
      .trim()
      .toLowerCase()
      .replace(/[^\p{L}\p{M}\p{N}\p{Pc} -]/gu, "")
      .replaceAll(" ", "-");
    const count = counts.get(base) ?? 0;
    counts.set(base, count + 1);
    return count === 0 ? base : `${base}-${count}`;
  });
}
