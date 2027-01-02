import lucide from "@codenhub/icons/data/lucide";
import simpleIcons from "@codenhub/icons/data/simple-icons";
import viteIcons from "@codenhub/icons/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

const iconsPlugin = viteIcons({
  mode: "svg",
  defaultPrefix: "lucide",
  // simple-icons only for brand marks, such as the GitHub logo in About.
  families: [lucide, simpleIcons],
});

export default defineConfig({
  // React's plugin, as the builds use it, so the icons plugin writes React's attribute names into an inlined
  // icon, such as a brand icon's `style` object, as it does in the app.
  plugins: [react(), iconsPlugin],
  test: {
    name: "app",
    environment: "jsdom",
    setupFiles: ["./src/test-setup.ts"],
    include: ["src/**/*.test.{ts,tsx}"],
    // Longer than the several waits of five seconds a test can make (src/test-setup.ts), so a wait that fails says what it waited for.
    testTimeout: 20_000,
  },
});
