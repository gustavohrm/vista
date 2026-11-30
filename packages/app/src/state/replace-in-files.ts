import type { FileResult } from "../domain/search/match";
import { isReplaceableMatch, replaceInText, type Replacer } from "../domain/search/replace";
import { decodeText, encodeText } from "../domain/text-codec";
import { WorkspaceError, type WorkspaceCapability, type WorkspaceFolder } from "../ports";

/** What Replace All did with one file. */
export type ReplaceFileOutcome =
  | { kind: "replaced"; count: number }
  /**
   * Left as it is: `changed` since the search, open with `unsaved` edits, or `read-only`, since saving
   * would replace its unreadable characters.
   */
  | { kind: "skipped"; reason: "changed" | "unsaved" | "read-only" }
  | { kind: "failed"; error: unknown };

export interface ReplaceInFilesOptions {
  workspace: Pick<WorkspaceCapability, "readFile" | "writeFile">;
  /** The results to replace in, with only the matches still shown. */
  files: readonly FileResult[];
  replace: Replacer;
  /** The open folder a result belongs to, or null once it has closed. */
  folderOf: (folderId: string) => WorkspaceFolder | null;
  /** Whether the file is open in a tab with unsaved edits, asked again just before it is written. */
  hasUnsavedEdits: (folderId: string, path: string) => boolean;
  /** Called after each file is written, so the index and the file's tab follow. */
  onWritten: (folder: WorkspaceFolder, path: string) => void;
}

/**
 * Replaces the matches in each file, as `docs/specs/search.md`, "Replacing across files", describes.
 * A file is read again and written only when it is the version the search read, and the write
 * passes that version as `expected`, so a change landing in between is refused too. A file open
 * with unsaved edits, or read-only, is skipped, and a failed write doesn't stop the others.
 *
 * @returns Each file that had matches to replace, with what was done with it, in the order given.
 */
export async function replaceInFiles({
  workspace,
  files,
  replace,
  folderOf,
  hasUnsavedEdits,
  onWritten,
}: ReplaceInFilesOptions): Promise<{ file: FileResult; outcome: ReplaceFileOutcome }[]> {
  const outcomes: { file: FileResult; outcome: ReplaceFileOutcome }[] = [];
  for (const file of files) {
    if (file.matches.some(isReplaceableMatch)) {
      // One file at a time, so the web asks for write access once, at the first write.
      // oxlint-disable-next-line eslint/no-await-in-loop -- as above
      outcomes.push({ file, outcome: await replaceInFile(file) });
    }
  }
  return outcomes;

  async function replaceInFile(file: FileResult): Promise<ReplaceFileOutcome> {
    const folder = folderOf(file.folderId);
    if (folder === null) {
      return { kind: "skipped", reason: "changed" };
    }
    if (hasUnsavedEdits(file.folderId, file.path)) {
      return { kind: "skipped", reason: "unsaved" };
    }
    if (file.isReadOnly) {
      return { kind: "skipped", reason: "read-only" };
    }
    try {
      const { bytes, stat } = await workspace.readFile(folder, file.path);
      if (stat.size !== file.size || stat.modifiedAt !== file.modifiedAt) {
        return { kind: "skipped", reason: "changed" };
      }
      const decoded = decodeText(bytes);
      if (decoded.kind !== "text") {
        return { kind: "skipped", reason: "read-only" };
      }
      const replaced = replaceInText(decoded.text, file.matches, replace);
      if (replaced.count === 0) {
        return { kind: "skipped", reason: "changed" };
      }
      if (hasUnsavedEdits(file.folderId, file.path)) {
        return { kind: "skipped", reason: "unsaved" };
      }
      await workspace.writeFile(folder, file.path, encodeText(replaced.text, decoded.hasBom), { expected: stat });
      onWritten(folder, file.path);
      return { kind: "replaced", count: replaced.count };
    } catch (error) {
      if (error instanceof WorkspaceError && (error.kind === "conflict" || error.kind === "not-found")) {
        return { kind: "skipped", reason: "changed" };
      }
      return { kind: "failed", error };
    }
  }
}
