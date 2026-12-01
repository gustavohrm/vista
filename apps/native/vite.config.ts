import lucide from "@codenhub/icons/data/lucide";
import simpleIcons from "@codenhub/icons/data/simple-icons";
import viteIcons from "@codenhub/icons/vite";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, ".", "");
  const host = env.TAURI_DEV_HOST || false;

  const iconsPlugin = viteIcons({
    mode: "svg",
    defaultPrefix: "lucide",
    // simple-icons only for brand marks, such as the GitHub logo in About.
    families: [lucide, simpleIcons],
  });

  return {
    root: "src",
    clearScreen: false,
    envPrefix: ["VITE_", "TAURI_ENV_"],
    plugins: [react(), tailwindcss(), iconsPlugin],
    // The search index's worker loads each format's reader on demand, which needs module output.
    worker: { format: "es" },
    build: {
      outDir: "../dist",
      emptyOutDir: true,
    },
    server: {
      host,
      port: 1420,
      strictPort: true,
      hmr: host
        ? {
            host,
            port: 1421,
            protocol: "ws",
          }
        : undefined,
    },
  };
});
