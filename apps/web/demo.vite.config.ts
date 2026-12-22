// Demo only: builds the real web app with the in-browser sample-data server
// (demo/mock-server.ts). Published to GitHub Pages by .github/workflows/demo-pages.yml.
import path from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const authClient = path.resolve(import.meta.dirname, "src/lib/auth-client.ts");

export default defineConfig({
  base: "./",
  plugins: [
    {
      name: "demo-auth-client",
      enforce: "pre",
      async resolveId(source, importer) {
        if (!importer || !source.endsWith("auth-client")) return null;
        const resolved = await this.resolve(source, importer, { skipSelf: true });
        if (resolved?.id === authClient) return path.resolve(import.meta.dirname, "demo/auth-client.ts");
        return null;
      },
    },
    react(),
    tailwindcss(),
  ],
  build: { outDir: path.resolve(import.meta.dirname, "dist-demo"), emptyOutDir: true, rollupOptions: { input: path.resolve(import.meta.dirname, "demo.html") } },
});
