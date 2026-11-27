import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  build: {
    target: "es2022",
    chunkSizeWarningLimit: 1200,
    // Fonts always stay files: embedded data addresses in the style sheet could be refused inside a Discord Activity.
    assetsInlineLimit: (file) => (file.endsWith(".woff2") ? false : undefined),
  },
});
