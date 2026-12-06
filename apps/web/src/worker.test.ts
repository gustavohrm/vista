import { describe, expect, it, vi } from "vitest";

import siteHeaders from "../../site/public/_headers?raw";
import siteWranglerConfig from "../../site/wrangler.json?raw";
import wranglerConfig from "../wrangler.json?raw";
import staticHeaders from "./public/_headers?raw";
import { SECURITY_HEADERS } from "./security-headers";
import worker from "./worker";

const MANIFEST = {
  version: "0.2.0",
  pub_date: "2026-11-13T00:00:00.000Z",
  platforms: {
    "windows-x86_64-nsis": { url: "0.2.0/Vista_0.2.0_x64-setup.exe", signature: "sig-w" },
    "linux-x86_64-appimage": { url: "0.2.0/Vista_0.2.0_amd64.AppImage", signature: "sig-l" },
    "linux-x86_64-deb": { url: "0.2.0/Vista_0.2.0_amd64.deb", signature: "sig-d" },
    "linux-x86_64-rpm": { url: "0.2.0/Vista-0.2.0-1.x86_64.rpm", signature: "sig-r" },
  },
};

function objectOf(text: string) {
  const bytes = new TextEncoder().encode(text);
  return {
    size: bytes.byteLength,
    httpEtag: '"etag-1"',
    get body() {
      return new Blob([bytes]).stream();
    },
    text: async () => text,
  };
}

function envWith(objects: Record<string, string>) {
  return {
    PUBLIC_ORIGIN: ORIGIN,
    ASSETS: { fetch: vi.fn(async (_request: Request) => new Response("app shell")) },
    SITE: { fetch: vi.fn(async (_request: Request) => new Response("site page")) },
    RELEASES: {
      get: vi.fn(async (key: string) => {
        const text = objects[key];
        return text === undefined ? null : objectOf(text);
      }),
    },
  };
}

const ORIGIN = "https://vista.example";
const request = (path: string, init?: RequestInit) => new Request(`${ORIGIN}${path}`, init);

describe("worker", () => {
  it.each(["/app/workspace/example", "/app/notes/today.md", "/app"])(
    "answers %s, which has no file, with the app's index.html",
    async (path) => {
      // The app has no routes, so any address under /app/ opens it (docs/specs/site.md, Not-found handling).
      const env = envWith({});
      const response = await worker.fetch(request(path), env);

      expect(await response.text()).toBe("app shell");
      expect(env.ASSETS.fetch).toHaveBeenCalledOnce();
      expect(env.ASSETS.fetch.mock.calls[0]?.[0].url).toBe(`${ORIGIN}/app/`);
      expect(env.SITE.fetch).not.toHaveBeenCalled();
    },
  );

  it.each(["/", "/docs/search/", "/pt-BR/", "/workspace/example", "/application"])(
    "hands %s to the site's Worker",
    async (path) => {
      const env = envWith({});
      const response = await worker.fetch(request(path), env);

      expect(await response.text()).toBe("site page");
      expect(env.SITE.fetch.mock.calls[0]?.[0].url).toBe(`${ORIGIN}${path}`);
      expect(env.ASSETS.fetch).not.toHaveBeenCalled();
      expect(env.RELEASES.get).not.toHaveBeenCalled();
    },
  );

  it("serves the manifest with installer URLs on the configured origin", async () => {
    const response = await worker.fetch(
      request("/releases/latest.json"),
      envWith({ "latest.json": JSON.stringify(MANIFEST) }),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-cache");
    expect(await response.json()).toEqual({
      ...MANIFEST,
      platforms: {
        "windows-x86_64-nsis": { url: `${ORIGIN}/releases/0.2.0/Vista_0.2.0_x64-setup.exe`, signature: "sig-w" },
        "linux-x86_64-appimage": { url: `${ORIGIN}/releases/0.2.0/Vista_0.2.0_amd64.AppImage`, signature: "sig-l" },
        "linux-x86_64-deb": { url: `${ORIGIN}/releases/0.2.0/Vista_0.2.0_amd64.deb`, signature: "sig-d" },
        "linux-x86_64-rpm": { url: `${ORIGIN}/releases/0.2.0/Vista-0.2.0-1.x86_64.rpm`, signature: "sig-r" },
      },
    });
  });

  it("points release URLs at the configured origin, whatever host the request names", async () => {
    const env = envWith({ "latest.json": JSON.stringify(MANIFEST) });
    const elsewhere = (path: string) => new Request(`https://attacker.example${path}`);

    const manifest = await (await worker.fetch(elsewhere("/releases/latest.json"), env)).json();
    const redirect = await worker.fetch(elsewhere("/download/windows"), env);

    expect(manifest.platforms["windows-x86_64-nsis"].url).toBe(`${ORIGIN}/releases/0.2.0/Vista_0.2.0_x64-setup.exe`);
    expect(redirect.headers.get("location")).toBe(`${ORIGIN}/releases/0.2.0/Vista_0.2.0_x64-setup.exe`);
  });

  it("says there is no update when nothing is published", async () => {
    const response = await worker.fetch(request("/releases/latest.json"), envWith({}));

    expect(response.status).toBe(204);
  });

  it("serves an installer as a download that never changes", async () => {
    const env = envWith({ "0.2.0/Vista_0.2.0_x64-setup.exe": "installer bytes" });
    const response = await worker.fetch(request("/releases/0.2.0/Vista_0.2.0_x64-setup.exe"), env);

    expect(response.status).toBe(200);
    expect(await response.text()).toBe("installer bytes");
    expect(response.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
    expect(response.headers.get("content-disposition")).toBe('attachment; filename="Vista_0.2.0_x64-setup.exe"');
    expect(response.headers.get("etag")).toBe('"etag-1"');
  });

  it("answers HEAD without a body", async () => {
    const env = envWith({ "0.2.0/Vista_0.2.0_x64-setup.exe": "installer bytes" });
    const response = await worker.fetch(request("/releases/0.2.0/Vista_0.2.0_x64-setup.exe", { method: "HEAD" }), env);

    expect(response.status).toBe(200);
    expect(response.headers.get("content-length")).toBe("15");
    expect(await response.text()).toBe("");
  });

  it.each([
    ["a missing installer", "/releases/0.2.0/nothing.exe"],
    ["a path that climbs out of a release", "/releases/0.2.0/..%2Flatest.json"],
    ["a folder that is not a version", "/releases/latest/Vista.exe"],
    ["a nested path", "/releases/0.2.0/a/b.exe"],
  ])("returns 404, not the app, for %s", async (_case, path) => {
    const env = envWith({ "latest.json": JSON.stringify(MANIFEST) });
    const response = await worker.fetch(request(path), env);

    expect(response.status).toBe(404);
    expect(env.ASSETS.fetch).not.toHaveBeenCalled();
    expect(env.SITE.fetch).not.toHaveBeenCalled();
  });

  it("refuses to change releases", async () => {
    const response = await worker.fetch(request("/releases/latest.json", { method: "PUT", body: "{}" }), envWith({}));

    expect(response.status).toBe(405);
    expect(response.headers.get("allow")).toBe("GET, HEAD");
  });

  it.each([
    ["windows", "Vista_0.2.0_x64-setup.exe"],
    ["linux", "Vista_0.2.0_amd64.AppImage"],
    ["deb", "Vista_0.2.0_amd64.deb"],
    ["rpm", "Vista-0.2.0-1.x86_64.rpm"],
  ])("redirects /download/%s to the current installer", async (platform, file) => {
    const response = await worker.fetch(
      request(`/download/${platform}`),
      envWith({ "latest.json": JSON.stringify(MANIFEST) }),
    );

    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe(`${ORIGIN}/releases/0.2.0/${file}`);
    expect(response.headers.get("cache-control")).toBe("no-cache");
  });

  it.each([
    ["the manifest", "/releases/latest.json", { "latest.json": JSON.stringify(MANIFEST) }],
    ["an installer", "/releases/0.2.0/Vista_0.2.0_x64-setup.exe", { "0.2.0/Vista_0.2.0_x64-setup.exe": "bytes" }],
    ["a download link", "/download/windows", { "latest.json": JSON.stringify(MANIFEST) }],
    ["a 404", "/releases/0.2.0/nothing.exe", {}],
    ["a 405", "/releases/latest.json", {}, { method: "PUT", body: "{}" }],
  ])("sets the security headers on %s", async (_case, path, objects, init?: RequestInit) => {
    const response = await worker.fetch(request(path, init), envWith(objects));

    for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
      expect(response.headers.get(name)).toBe(value);
    }
  });

  it.each([
    ["the static app", staticHeaders],
    ["the site", siteHeaders],
  ])("gives %s the same security headers as the Worker's own responses", (_case, headers) => {
    const lines = headers.split("\n").filter((line) => line.trim() !== "" && !line.startsWith("#"));
    expect(lines[0]).toBe("/*");
    const declared = Object.fromEntries(
      lines.slice(1).map((line) => {
        const colon = line.indexOf(":");
        return [line.slice(0, colon).trim().toLowerCase(), line.slice(colon + 1).trim()];
      }),
    );

    expect(declared).toEqual(SECURITY_HEADERS);
  });

  describe("assets configuration", () => {
    interface Config {
      name: string;
      main?: string;
      routes: { pattern: string; zone_name: string }[];
      assets: Record<string, unknown>;
      services?: { binding: string; service: string }[];
    }
    const app = JSON.parse(wranglerConfig) as Config;
    const site = JSON.parse(siteWranglerConfig) as Config;

    it("runs the app's Worker first only for the release routes, and for a missing file", () => {
      // Without `not_found_handling`, an address with no file reaches the Worker, which answers one under /app/
      // with the app; `404-page` or `single-page-application` would answer it from the assets instead.
      expect(app.assets.directory).toBe("./dist");
      expect(app.assets.not_found_handling).toBeUndefined();
      expect(app.assets.run_worker_first).toEqual(["/releases/*", "/download/*"]);
    });

    it("serves the site from its own Worker, with the nearest 404 page for a missing address", () => {
      expect(site.name).toBe("vista-site");
      expect(site.main).toBeUndefined();
      expect(site.assets.directory).toBe("./dist");
      expect(site.assets.not_found_handling).toBe("404-page");
      expect(app.services).toEqual([{ binding: "SITE", service: site.name }]);
    });

    it("puts both Workers on one origin, the app's on its paths and the site's on the rest", () => {
      const [siteRoute] = site.routes;
      const host = siteRoute?.pattern.replace(/\/\*$/, "");

      expect(site.routes).toEqual([{ pattern: `${host}/*`, zone_name: siteRoute?.zone_name }]);
      expect(app.routes).toEqual(
        ["/app", "/app/*", "/releases/*", "/download/*"].map((path) => ({
          pattern: `${host}${path}`,
          zone_name: siteRoute?.zone_name,
        })),
      );
    });
  });

  it("says so when there is no desktop release to download", async () => {
    const response = await worker.fetch(request("/download/windows"), envWith({}));

    expect(response.status).toBe(404);
    expect(await response.text()).toBe("No desktop release has been published yet.");
  });

  it("hands /download/ itself to the site's Worker, where the download page is", async () => {
    const env = envWith({ "latest.json": JSON.stringify(MANIFEST) });
    const response = await worker.fetch(request("/download/"), env);

    expect(env.SITE.fetch).toHaveBeenCalledOnce();
    expect(await response.text()).toBe("site page");
    expect(env.ASSETS.fetch).not.toHaveBeenCalled();
  });

  it("returns 404 for a platform it has no installer for", async () => {
    const response = await worker.fetch(
      request("/download/macos"),
      envWith({ "latest.json": JSON.stringify(MANIFEST) }),
    );

    expect(response.status).toBe(404);
  });
});
