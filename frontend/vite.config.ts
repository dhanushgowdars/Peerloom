import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const page = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
  plugins: [react()],
  // The security policy allows only files from this site, so nothing may be a "data:" address.
  build: {
    assetsInlineLimit: 0,
    // The second page holds the two design concepts.
    rolldownOptions: { input: [page("index.html"), page("concepts/index.html")] },
  },
  server: { proxy: { "/api": "http://127.0.0.1:8000" } },
});
