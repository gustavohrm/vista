import { openUrl as openWithSystem } from "@tauri-apps/plugin-opener";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { openUrl } from "./open-url";

vi.mock("@tauri-apps/plugin-opener", () => ({ openUrl: vi.fn(() => Promise.resolve()) }));

describe("openUrl", () => {
  beforeEach(() => {
    vi.mocked(openWithSystem).mockClear();
  });

  it.each(["https://vista.coden.dev/docs/", "http://example.com/a?b=c", "mailto:someone@example.com"])(
    "opens a web or mail address with the system: %s",
    async (url) => {
      await openUrl(url);
      expect(openWithSystem).toHaveBeenCalledWith(url);
    },
  );

  it.each(["file:///C:/Windows/System32/calc.exe", "javascript:alert(1)", "vscode://file/a", "docs/guide.md", ""])(
    "refuses anything else without asking the system: %s",
    async (url) => {
      await expect(openUrl(url)).rejects.toThrow("Only web and mail addresses can be opened.");
      expect(openWithSystem).not.toHaveBeenCalled();
    },
  );
});
