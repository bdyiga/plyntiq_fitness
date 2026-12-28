import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import type { Plugin } from "vite";

const here = import.meta.dirname;

/** Writes /sw.js at the end of a build, listing the files that build made. */
export function offline(): Plugin {
  return {
    name: "plyntiq-offline",
    apply: "build",
    enforce: "post",
    generateBundle(_options, bundle) {
      const files = [...Object.keys(bundle).filter((f) => /^assets\/.*\.(js|css|woff2)$/.test(f)).map((f) => `/${f}`).sort(), "/theme-init.js"];
      const hash = createHash("sha256").update(files.join());
      for (const f of ["../index.html", "../public/theme-init.js", "../public/_headers", "sw.js"]) hash.update(readFileSync(path.join(here, f)));
      const source = readFileSync(path.join(here, "sw.js"), "utf8")
        .replace("__VERSION__", hash.digest("hex").slice(0, 12))
        .replace("__FILES__", () => JSON.stringify(files));
      this.emitFile({ type: "asset", fileName: "sw.js", source });
    },
  };
}
