import { createI18n } from "@codenhub/i18n";
import { describe, expect, it } from "vitest";

import { SITE_LOCALES } from "../i18n/locales";
import { chooseLocale, localeScriptSource, redirectConfig } from "./locale-redirect";

const config = redirectConfig();
const i18n = createI18n({ locales: SITE_LOCALES, defaultLocale: "en", loadLocale: () => ({}) });

describe("chooseLocale", () => {
  it.each([
    [["pt-BR"]],
    [["pt-PT", "en"]],
    [["pt"]],
    [["es-MX"]],
    [["es-ES", "pt-BR"]],
    [["en-GB", "pt-BR"]],
    [["fr-FR", "es"]],
    [["de-DE", "fr"]],
    [["zh-TW"]],
    [["und", "es"]],
    [["not a tag", "pt"]],
    [[]],
  ])("picks what matchLocale() picks for %j", (preferences) => {
    expect(chooseLocale(config, undefined, preferences)).toBe(i18n.matchLocale(preferences));
  });

  it("puts a saved language before the browser's", () => {
    expect(chooseLocale(config, "es", ["pt-BR"])).toBe("es");
    expect(chooseLocale(config, "en", ["pt-BR"])).toBe("en");
  });

  it("matches a saved language the site no longer lists as the browser's first", () => {
    expect(chooseLocale(config, "pt-PT", ["es"])).toBe("pt-BR");
  });

  it("ignores a saved value that isn't a language", () => {
    expect(chooseLocale(config, 42, ["es"])).toBe("es");
  });
});

describe("localeScriptSource", () => {
  it("is a script with its configuration written in", () => {
    const source = localeScriptSource();
    expect(source).toContain('"storageKey":"vista-site-locale"');
    expect(() => new Function(source)).not.toThrow();
  });
});
