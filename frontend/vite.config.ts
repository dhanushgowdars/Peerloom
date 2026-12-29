import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const page = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
  plugins: [react()],
  // The security policy allows only files from this site, so nothing may be a "data:" address.
  build: {
    assetsInlineLimit: 0,
    rolldownOptions: {
      // The second page shows every part of the interface in every state. Nothing links to it.
      input: [page("index.html"), page("kit/index.html")],
      // A page loads the parts that it uses, and not everything that src/ui exports.
      treeshake: { moduleSideEffects: (id) => !/\/src\/(ui|lib)\/[\w-]+\.tsx?$/.test(id) },
    },
  },
  server: {
    // To run beside others: PEERLOOM_API=http://127.0.0.1:8101 npx vite --port 5201
    // The API must allow that address: PEERLOOM_ALLOWED_ORIGINS='["http://localhost:5201"]'
    proxy: { "/api": process.env.PEERLOOM_API ?? "http://127.0.0.1:8000" },
  },
});
