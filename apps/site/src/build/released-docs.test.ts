import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";

import { afterEach, describe, expect, it } from "vitest";

import { checkOutReleasedDocs, releasedVersion, RELEASE_MANIFEST } from "./released-docs";

// Each test builds throwaway repositories, with no global or system git configuration, so a signing key or a
// hook on the machine running the tests can't change what they do.
const scratch: string[] = [];

function folder(): string {
  const path = mkdtempSync(join(tmpdir(), "vista-docs-test-"));
  scratch.push(path);
  return path;
}

const gitEnv = {
  ...process.env,
  GIT_CONFIG_NOSYSTEM: "1",
  GIT_CONFIG_GLOBAL: join(tmpdir(), "vista-docs-test-no-config"),
  GIT_AUTHOR_NAME: "Test",
  GIT_AUTHOR_EMAIL: "test@example.com",
  GIT_COMMITTER_NAME: "Test",
  GIT_COMMITTER_EMAIL: "test@example.com",
};

function git(cwd: string, ...args: string[]): string {
  return execFileSync("git", args, { cwd, env: gitEnv, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
}

function write(root: string, files: Record<string, string>): void {
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
}

/**
 * A repository with one commit per release, each tagged, holding the files it lists. Its line endings are LF
 * on every platform, as Vista's own `.gitattributes` makes them.
 */
function repository(releases: Record<string, Record<string, string>>): string {
  const root = folder();
  git(root, "init", "--quiet", "--initial-branch=main");
  write(root, { ".gitattributes": "* text=auto eol=lf\n" });
  for (const [tag, files] of Object.entries(releases)) {
    write(root, files);
    git(root, "add", "--all");
    git(root, "commit", "--quiet", "--message", tag);
    git(root, "tag", "--annotate", tag, "--message", tag);
  }
  return root;
}

/** A `fetch` that serves a release manifest naming a version. */
function manifest(version: string): typeof fetch {
  return (async () => Response.json({ version, platforms: {} })) as typeof fetch;
}

afterEach(() => {
  for (const path of scratch.splice(0)) {
    rmSync(path, { recursive: true, force: true });
  }
});

describe("the released version", () => {
  it("is the version the release manifest serves, a pre-release included", async () => {
    let asked: unknown;
    const load = (async (url: string) => {
      asked = url;
      return Response.json({ version: "0.2.0-beta.1" });
    }) as typeof fetch;
    await expect(releasedVersion(load)).resolves.toBe("0.2.0-beta.1");
    expect(asked).toBe(RELEASE_MANIFEST);
    expect(RELEASE_MANIFEST).toBe("https://vista.coden.dev/releases/latest.json");
  });

  it("fails when the manifest can't be fetched", async () => {
    const offline = (async () => {
      throw new TypeError("fetch failed");
    }) as typeof fetch;
    await expect(releasedVersion(offline)).rejects.toThrow(/Could not fetch/);
    const missing = (async () => new Response("Not found", { status: 404 })) as typeof fetch;
    await expect(releasedVersion(missing)).rejects.toThrow(/HTTP 404/);
  });

  it("fails when the manifest names no version, or something else in its place", async () => {
    const notJson = (async () => new Response("<html>")) as typeof fetch;
    await expect(releasedVersion(notJson)).rejects.toThrow(/not JSON/);
    await expect(releasedVersion((async () => Response.json({})) as typeof fetch)).rejects.toThrow(/no version/);
    await expect(releasedVersion(manifest("--upload-pack=x"))).rejects.toThrow(/no version/);
    await expect(releasedVersion(manifest("1.0.0/../../main"))).rejects.toThrow(/no version/);
  });
});

// Each test runs a dozen git commands, which take seconds on Windows.
describe("the released docs", { timeout: 30_000 }, () => {
  const releases = {
    "v0.0.4": {
      "docs/changelog/index.md": "- [0.0.4](0.0.4.md)\n",
      "packages/app/docs/search.md": "Search, as released in 0.0.4\n",
      "packages/app/docs/pt-BR/search.md": "Busca, 0.0.4\n",
    },
    "v0.0.5": {
      "docs/changelog/index.md": "- [0.0.5](0.0.5.md)\n- [0.0.4](0.0.4.md)\n",
      "packages/app/docs/search.md": "Search, as released in 0.0.5\n",
      "apps/web/docs/install.md": "Install, new in 0.0.5\n",
    },
  };

  it("are the served version's tag, never a newer one, nor the working tree", async () => {
    const root = repository(releases);
    write(root, { "packages/app/docs/search.md": "Search, unreleased\n" });
    const into = folder();
    await expect(checkOutReleasedDocs({ repository: root, into, load: manifest("0.0.4") })).resolves.toBe("0.0.4");
    expect(readFileSync(join(into, "packages/app/docs/search.md"), "utf8")).toBe("Search, as released in 0.0.4\n");
    expect(readFileSync(join(into, "packages/app/docs/pt-BR/search.md"), "utf8")).toBe("Busca, 0.0.4\n");
    expect(readFileSync(join(into, "docs/changelog/index.md"), "utf8")).toBe("- [0.0.4](0.0.4.md)\n");
    // A folder the tag doesn't have is left out, here the web app's docs, which 0.0.5 adds.
    expect(existsSync(join(into, "apps/web/docs"))).toBe(false);
  });

  it("leave the working tree, the index, and the branch as they were", async () => {
    const root = repository(releases);
    write(root, { "packages/app/docs/search.md": "Search, unreleased\n" });
    git(root, "add", "packages/app/docs/search.md");
    const before = [git(root, "status", "--porcelain"), git(root, "rev-parse", "HEAD"), git(root, "write-tree")];
    await checkOutReleasedDocs({ repository: root, into: folder(), load: manifest("0.0.4") });
    const after = [git(root, "status", "--porcelain"), git(root, "rev-parse", "HEAD"), git(root, "write-tree")];
    expect(after).toEqual(before);
    expect(readFileSync(join(root, "packages/app/docs/search.md"), "utf8")).toBe("Search, unreleased\n");
  });

  it("read a pre-release's tag once the manifest serves it", async () => {
    const root = repository({
      ...releases,
      "v0.2.0-beta.1": { "packages/app/docs/search.md": "Search, beta\n" },
    });
    const into = folder();
    await checkOutReleasedDocs({ repository: root, into, load: manifest("0.2.0-beta.1") });
    expect(readFileSync(join(into, "packages/app/docs/search.md"), "utf8")).toBe("Search, beta\n");
  });

  it("fetch the tag from origin when a shallow clone doesn't have it", async () => {
    const origin = repository(releases);
    const clone = folder();
    git(clone, "clone", "--quiet", "--depth=1", "--no-tags", "--branch=main", pathToFileURL(origin).href, ".");
    expect(git(clone, "tag", "--list")).toBe("");
    const into = folder();
    await checkOutReleasedDocs({ repository: clone, into, load: manifest("0.0.4") });
    expect(readFileSync(join(into, "packages/app/docs/search.md"), "utf8")).toBe("Search, as released in 0.0.4\n");
    expect(git(clone, "rev-parse", "--is-shallow-repository")).toBe("true");
  });

  it("fail when the served version has no tag", async () => {
    const root = repository(releases);
    await expect(checkOutReleasedDocs({ repository: root, into: folder(), load: manifest("0.0.6") })).rejects.toThrow(
      /Could not fetch the released tag v0\.0\.6/,
    );
  });

  it("fail when the tag has no changelog", async () => {
    const root = repository({ "v0.0.1": { "README.md": "Vista\n" } });
    await expect(checkOutReleasedDocs({ repository: root, into: folder(), load: manifest("0.0.1") })).rejects.toThrow(
      /v0\.0\.1 has no docs\/changelog/,
    );
  });

  it("fail when the manifest can't be read", async () => {
    const root = repository(releases);
    const offline = (async () => new Response("", { status: 503 })) as typeof fetch;
    await expect(checkOutReleasedDocs({ repository: root, into: folder(), load: offline })).rejects.toThrow(/HTTP 503/);
  });
});
