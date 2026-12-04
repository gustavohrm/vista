import { describe, expect, it } from "vitest";

import { docIdFor, splitDocId } from "./docs-sources";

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
