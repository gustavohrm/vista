import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { FEATURE_DOC_FOLDERS } from "../lib/docs-sources";

// A production build reads the feature docs and the changelog from the released tag, never from the working
// tree, so a merge to `main` can't publish documentation of an unreleased feature (docs/specs/site.md, "The
// docs' sources"). This module finds that tag and checks its folders out where the build reads them.

/** The update manifest the release uploads last, naming the version the site and the downloads serve. */
export const RELEASE_MANIFEST = "https://vista.coden.dev/releases/latest.json";

/** The changelog's folder, which every released tag has. */
export const CHANGELOG_FOLDER = "docs/changelog";

// A version as the release writes it, a pre-release included, such as `0.2.0-beta.1`. Checked before it names
// a git ref, so a manifest can't pass an option or a path in its place.
const VERSION = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;

/**
 * The version the release manifest serves.
 *
 * @param load - Fetches the manifest; the global `fetch` by default.
 * @param url - The manifest's address.
 * @returns The version, such as `0.0.5` or `0.2.0-beta.1`.
 * @throws When the manifest can't be fetched or names no version.
 */
export async function releasedVersion(load: typeof fetch = fetch, url = RELEASE_MANIFEST): Promise<string> {
  let response: Response;
  try {
    response = await load(url);
  } catch (error) {
    throw new Error(`Could not fetch ${url} to find the released version.`, { cause: error });
  }
  if (!response.ok) {
    throw new Error(`Could not fetch ${url} to find the released version: HTTP ${response.status}.`);
  }
  let manifest: unknown;
  try {
    manifest = await response.json();
  } catch (error) {
    throw new Error(`${url} is not JSON.`, { cause: error });
  }
  const version = (manifest as { version?: unknown } | null)?.version;
  if (typeof version !== "string" || !VERSION.test(version)) {
    throw new Error(`${url} names no version.`);
  }
  return version;
}

function git(repository: string, args: string[], env?: NodeJS.ProcessEnv): string {
  return execFileSync("git", args, {
    cwd: repository,
    env: env ?? process.env,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

function tryGit(repository: string, args: string[]): string | undefined {
  try {
    return git(repository, args);
  } catch {
    return undefined;
  }
}

/**
 * Makes sure the repository has a tag, fetching it from `origin` when it doesn't, as in a shallow clone that
 * fetched no tags. A shallow clone fetches only the tag's commit, so the history it lacks stays out of it.
 *
 * @param repository - The repository's root.
 * @param tag - The tag, such as `v0.0.5`.
 * @throws When the tag can't be fetched.
 */
function ensureTag(repository: string, tag: string): void {
  const ref = `refs/tags/${tag}`;
  if (tryGit(repository, ["rev-parse", "--verify", "--quiet", `${ref}^{commit}`]) !== undefined) {
    return;
  }
  const shallow = tryGit(repository, ["rev-parse", "--is-shallow-repository"]) === "true";
  try {
    git(repository, ["fetch", "--no-tags", ...(shallow ? ["--depth=1"] : []), "origin", `+${ref}:${ref}`]);
  } catch (error) {
    throw new Error(`Could not fetch the released tag ${tag} from origin.`, { cause: error });
  }
}

/**
 * Writes some of a tag's folders into another folder, laid out as in the repository, through a throwaway git
 * index, so the working tree, the index, and the checked-out branch are left as they were. A folder the tag
 * doesn't have is left out, unless it is required.
 *
 * @param options.repository - The repository's root.
 * @param options.tag - The tag, such as `v0.0.5`.
 * @param options.folders - The folders, relative to the repository's root.
 * @param options.required - The folders the tag must have.
 * @param options.into - An empty folder to write them into.
 * @throws When the tag can't be fetched or lacks a required folder.
 */
export function checkOutTag(options: {
  repository: string;
  tag: string;
  folders: readonly string[];
  required: readonly string[];
  into: string;
}): void {
  const { repository, tag, folders, required, into } = options;
  ensureTag(repository, tag);
  const scratch = mkdtempSync(join(tmpdir(), "vista-index-"));
  const env = { ...process.env, GIT_INDEX_FILE: join(scratch, "index") };
  try {
    for (const folder of folders) {
      const tree = tryGit(repository, ["rev-parse", "--verify", "--quiet", `refs/tags/${tag}:${folder}`]);
      if (tree === undefined) {
        if (required.includes(folder)) {
          throw new Error(`The released tag ${tag} has no ${folder}/.`);
        }
        continue;
      }
      git(repository, ["read-tree", `--prefix=${folder}/`, tree], env);
    }
    // `--prefix` is prepended to each path as written, so it ends with a separator.
    git(repository, ["checkout-index", "--all", `--prefix=${join(into, "/").replaceAll("\\", "/")}`], env);
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

/**
 * Checks the feature docs and the changelog out from the tag of the version the release manifest serves.
 *
 * @param options.repository - The repository's root.
 * @param options.into - An empty folder to write them into.
 * @param options.load - Fetches the manifest; the global `fetch` by default.
 * @returns The released version.
 * @throws When the manifest or the tag can't be read.
 */
export async function checkOutReleasedDocs(options: {
  repository: string;
  into: string;
  load?: typeof fetch;
}): Promise<string> {
  const version = await releasedVersion(options.load);
  checkOutTag({
    repository: options.repository,
    tag: `v${version}`,
    folders: [CHANGELOG_FOLDER, ...FEATURE_DOC_FOLDERS],
    required: [CHANGELOG_FOLDER],
    into: options.into,
  });
  return version;
}
