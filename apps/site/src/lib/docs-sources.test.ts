import { describe, expect, it } from "vitest";

import { docIdFor, docsLinksIn, findAddressClashes, findMissingDocsLinks, splitDocId } from "./docs-sources";

describe("a docs file's address", () => {
  it("is its path in its docs folder, in English at the folder's root", () => {
    expect(docIdFor("search.md")).toBe("en/search");
    expect(docIdFor("editing/tables.md")).toBe("en/editing/tables");
  });

  it("is in a translation's language under the locale's folder", () => {
    expect(docIdFor("pt-BR/search.md")).toBe("pt-BR/search");
    expect(docIdFor("es/editing/tables.md")).toBe("es/editing/tables");
  });

  it("treats a folder named after no site language as part of the address", () => {
    expect(docIdFor("fr/search.md")).toBe("en/fr/search");
    expect(docIdFor("en/search.md")).toBe("en/en/search");
  });

  it("splits back into its language and address", () => {
    expect(splitDocId("pt-BR/editing/tables")).toEqual({ locale: "pt-BR", address: "editing/tables" });
  });
});

describe("two sources for one address", () => {
  it("fail the build, in any language", () => {
    const clashes = findAddressClashes([
      { folder: "packages/app/docs", id: "en/search" },
      { folder: "packages/app/docs", id: "pt-BR/search" },
      { folder: "apps/web/docs", id: "es/search" },
      { folder: "apps/site/src/content/guides", id: "en/getting-started" },
    ]);
    expect(clashes).toEqual(["/docs/search/ has more than one source: packages/app/docs, apps/web/docs."]);
  });

  it("include a doc at the changelog's address", () => {
    expect(findAddressClashes([{ folder: "apps/native/docs", id: "en/changelog/0.0.4" }])).toEqual([
      "/docs/changelog/0.0.4/ has more than one source: apps/native/docs, docs/changelog.",
    ]);
  });

  it("leave one source in several languages alone", () => {
    expect(
      findAddressClashes([
        { folder: "packages/app/docs", id: "en/search" },
        { folder: "packages/app/docs", id: "pt-BR/search" },
      ]),
    ).toEqual([]);
  });
});

describe("a guide's links into the docs", () => {
  it("are read in every language, inline and as references, without their fragments", () => {
    const markdown = [
      "See [Search](/docs/search/) and [Settings](/pt-BR/docs/settings/#arquivos).",
      "The [changelog](/es/docs/changelog/0.0.4/), [the docs](/docs/), and [the app](/app/).",
      "[tables]: /docs/editing/tables/",
    ].join("\n");
    expect(docsLinksIn(markdown)).toEqual(["search", "settings", "changelog/0.0.4", "", "editing/tables"]);
  });

  it("fail the build when one leads to a feature doc the released tag doesn't have", () => {
    const guides = [
      { folder: "apps/site/src/content/guides", id: "en/getting-started", body: "[Search](/docs/search/)" },
      { folder: "apps/site/src/content/guides", id: "pt-BR/getting-started", body: "[Tabelas](/pt-BR/docs/tables/)" },
    ];
    expect(findMissingDocsLinks(guides, new Set(["getting-started", "search", "changelog"]))).toEqual([
      "The guide pt-BR/getting-started links to /docs/tables/, which the released docs don't have.",
    ]);
  });
});
