import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

/** The custom properties a rule block declares, by name, as written. */
function declarations(css: string, selector: string): Map<string, string> {
  const start = css.indexOf(`${selector} {`);
  const body = css.slice(start + selector.length + 2, css.indexOf("\n}", start));
  return new Map(
    [...body.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map(([, name = "", value = ""]) => [name, value.trim()]),
  );
}

/** The dark half of a `light-dark()` pair, or the value itself. */
function dark(value: string): string {
  const pair = /^light-dark\((.+)\)$/.exec(value)?.[1];
  if (pair === undefined) {
    return value;
  }
  // The halves are split at the top-level comma; a half can be a function with commas of its own.
  let depth = 0;
  for (let index = 0; index < pair.length; index += 1) {
    const character = pair[index];
    depth += character === "(" ? 1 : character === ")" ? -1 : 0;
    if (character === "," && depth === 0) {
      return pair.slice(index + 1).trim();
    }
  }
  return value;
}

describe("the site's colours", () => {
  it("are the app's Daylight dark theme", () => {
    const app = declarations(read("../../../packages/app/src/style.css"), ":root,\n.theme-daylight");
    const site = declarations(read("./styles/site.css"), ":root");
    const shared = [...site.keys()].filter((name) => name.startsWith("--color-") && app.has(name));

    expect(shared.length).toBeGreaterThan(20);
    expect(shared.filter((name) => site.get(name) !== dark(app.get(name) ?? ""))).toEqual([]);
  });
});
