/*
 * Tests whether AI reads quick notes better than the fixed rules do. Started
 * from GitHub: Actions → AI test for quick notes (docs/quick-notes.md). It
 * needs CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN. Without them it only
 * prints what a run would use.
 */
import { appendFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

const vite = await createServer({ root: fileURLToPath(new URL("..", import.meta.url)), configFile: false, logLevel: "error", server: { middlewareMode: true, ws: false }, optimizeDeps: { noDiscovery: true }, appType: "custom" });
try {
  const { run, report, headline, estimate, MOST_NEURONS } = await vite.ssrLoadModule("/ai-test/run.ts");
  const { MODELS } = await vite.ssrLoadModule("/ai-test/models.ts");
  const { CLOUDFLARE_ACCOUNT_ID: account, CLOUDFLARE_API_TOKEN: token, GITHUB_STEP_SUMMARY: summary } = process.env;
  if (!account || !token) {
    for (const m of MODELS) console.log(`${m.name}: about ${Math.round(estimate(m))} neurons`);
    console.log(`A run stops at ${MOST_NEURONS}. The first 10000 a day are free. Nothing was sent: CLOUDFLARE_ACCOUNT_ID or CLOUDFLARE_API_TOKEN isn't set.`);
    if (process.env.CI) process.exitCode = 1;
  } else {
    const results = await run({ account, token, fetch, log: console.log });
    const text = report(results);
    console.log(`\n${text}`);
    if (summary) appendFileSync(summary, text);
    if (process.env.CI) console.log(`::notice title=AI test for quick notes::${headline(results)}`);
    if (results.every((r) => r.stopped)) process.exitCode = 1;
  }
} finally {
  await vite.close();
}
