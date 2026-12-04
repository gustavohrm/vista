import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { parseChangelogIndex } from "../../../../packages/app/src/domain/changelog";
import { publishedVersions, releaseFor, releasesIn } from "./changelog";

const index = readFileSync(new URL("../../../../docs/changelog/index.md", import.meta.url), "utf8");

describe("the site's changelog", () => {
  it("shows each version the index publishes, newest first, and no other", () => {
    expect(publishedVersions()).toEqual(parseChangelogIndex(index).map((page) => page.replace(/\.md$/, "")));
  });

  it("shows a translated entry in its language, and the English one where there is none", () => {
    const versions = publishedVersions();
    const [newest] = versions;
    const oldest = versions.at(-1);
    expect(newest && releaseFor(newest, "pt-BR")?.translated).toBe(true);
    expect(oldest && releaseFor(oldest, "pt-BR")).toMatchObject({ translated: false, entry: { version: oldest } });
    expect(releasesIn("en").every((release) => release.translated)).toBe(true);
  });

  it("has no release for a version the index doesn't list", () => {
    expect(releaseFor("9.9.9", "en")).toBeUndefined();
  });
});
