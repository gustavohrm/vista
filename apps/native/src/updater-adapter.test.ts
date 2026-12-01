import { describe, expect, it } from "vitest";

import { readNotesByLocale, readReleaseDate } from "./updater-adapter";

describe("readNotesByLocale", () => {
  it("keeps each locale's summary, trimmed", () => {
    expect(
      readNotesByLocale({ "pt-BR": " Pastas abrem mais rápido.\n", es: "Las carpetas se abren más rápido." }),
    ).toEqual({
      "pt-BR": "Pastas abrem mais rápido.",
      es: "Las carpetas se abren más rápido.",
    });
  });

  it("leaves out a summary that is empty or not text", () => {
    expect(readNotesByLocale({ "pt-BR": " ", es: 3, fr: "Les dossiers s'ouvrent plus vite." })).toEqual({
      fr: "Les dossiers s'ouvrent plus vite.",
    });
  });

  it.each([undefined, null, "notes", ["a"], {}])("gives nothing for a manifest without summaries: %j", (value) => {
    expect(readNotesByLocale(value)).toBeUndefined();
  });
});

describe("readReleaseDate", () => {
  it("keeps the day of the manifest's publication time", () => {
    expect(readReleaseDate("2026-11-25T18:04:31.120Z")).toBe("2026-11-25");
  });

  it.each([undefined, null, 3, "", "soon", "2026-13-40T00:00:00Z"])(
    "gives nothing for a date it cannot read: %j",
    (value) => {
      expect(readReleaseDate(value)).toBeUndefined();
    },
  );
});
