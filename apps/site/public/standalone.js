// A copy of the web app installed before the app moved to `/app/` opens `/` until the browser applies the
// manifest's new `start_url`. Shown in that window, the landing page sends it straight to the app.
// Loaded without `defer` from the landing page's `<head>`, so the page never shows first (docs/specs/site.md).
if (window.matchMedia("(display-mode: standalone)").matches) {
  window.location.replace("/app/");
}
