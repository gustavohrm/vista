import { describe, expect, it } from "vitest";

import { EMPTY_LOOK, setColumnWidth, TABLES_STORAGE_KEY } from "../domain/table";
import { createTableStore, MAX_STORED_TABLES, tableKey } from "./tables";
import type { KeyValueStorage } from "./workspaces";

function memoryStorage(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial));
  return {
    values,
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
    removeItem: (key: string) => void values.delete(key),
  } satisfies KeyValueStorage & { values: Map<string, string> };
}

const wide = setColumnWidth(EMPTY_LOOK, { column: 0, width: 200 });
const stored = (storage: ReturnType<typeof memoryStorage>) =>
  JSON.parse(storage.values.get(TABLES_STORAGE_KEY) ?? "{}");

describe("the table store", () => {
  it("keeps a file's look under its folder and path, and reads it back", () => {
    const storage = memoryStorage();
    const store = createTableStore({ storage, now: () => 7 });

    store.write(tableKey("f1", "a/data.csv"), wide);

    expect(stored(storage).files["f1/a/data.csv"]).toEqual({ usedAt: 7, columns: { "0": { width: 200 } } });
    expect(createTableStore({ storage, now: () => 8 }).read("f1/a/data.csv")).toEqual(wide);
  });

  it("drops a file's entry once nothing differs from the defaults", () => {
    const storage = memoryStorage();
    const store = createTableStore({ storage, now: () => 1 });
    store.write("f/a.csv", wide);

    store.write("f/a.csv", EMPTY_LOOK);

    expect(stored(storage).files).toEqual({});
  });

  it("keeps at most 500 files, dropping the least recently used", () => {
    const storage = memoryStorage();
    let time = 0;
    const store = createTableStore({ storage, now: () => time++ });
    for (let index = 0; index <= MAX_STORED_TABLES; index++) {
      store.write(`f/${index}.csv`, wide);
    }

    const keys = Object.keys(stored(storage).files);
    expect(keys).toHaveLength(MAX_STORED_TABLES);
    expect(keys).not.toContain("f/0.csv");
  });

  it("moves the entries of a renamed file or folder, and deletes those of a deleted one", () => {
    const storage = memoryStorage();
    const store = createTableStore({ storage, now: () => 1 });
    store.write("f/docs/a.csv", wide);
    store.write("f/docs/b.csv", wide);
    store.write("f/docsx.csv", wide);

    store.move({ folderId: "f", from: "docs", to: "notes" });
    store.move({ folderId: "f", from: "notes/a.csv", to: "notes/c.csv" });
    store.remove({ folderId: "f", path: "notes/b.csv" });

    expect(Object.keys(stored(storage).files).sort()).toEqual(["f/docsx.csv", "f/notes/c.csv"]);
  });

  it("shows the defaults and writes nothing when storage fails", () => {
    const broken: KeyValueStorage = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
      removeItem: () => {},
    };
    const store = createTableStore({ storage: broken, now: () => 1 });

    expect(store.read("f/a.csv")).toEqual(EMPTY_LOOK);
    expect(() => store.write("f/a.csv", wide)).not.toThrow();
  });

  it("leaves a store written by another version alone", () => {
    const text = '{"version":2,"files":{}}';
    const storage = memoryStorage({ [TABLES_STORAGE_KEY]: text });

    createTableStore({ storage, now: () => 1 }).write("f/a.csv", wide);

    expect(storage.values.get(TABLES_STORAGE_KEY)).toBe(text);
  });
});

describe("a damaged table store", () => {
  it("is written over, since it holds nothing to keep", () => {
    const storage = memoryStorage({ [TABLES_STORAGE_KEY]: "{" });

    createTableStore({ storage, now: () => 1 }).write("f/a.csv", wide);

    expect(stored(storage).files["f/a.csv"]).toBeDefined();
  });
});
