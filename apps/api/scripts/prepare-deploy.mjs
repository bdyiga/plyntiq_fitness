// Prepares a production deploy for the Deploy workflow (.github/workflows/deploy.yml):
// finds or creates the D1 database, works out the app's address, and writes
//   wrangler.deploy.json  - wrangler.jsonc with production vars and the real database ID
//   <secrets file>        - Worker secrets to upload with the deploy
// Reads CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID, RESEND_API_KEY, MAIL_FROM,
// SUPPORT_EMAIL and, optionally, APP_ORIGIN (a custom domain) from the environment.
// Prints no secret values.
//
// Local check without Cloudflare: node scripts/prepare-deploy.mjs --offline <secrets-file>
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const here = path.resolve(import.meta.dirname, "..");
const offline = process.argv.includes("--offline");
const secretsFile = process.argv.filter((a) => !a.startsWith("--")).at(2) ?? path.join(process.env.RUNNER_TEMP ?? here, "worker-secrets.json");

const env = process.env;
const missing = ["RESEND_API_KEY", "MAIL_FROM", "SUPPORT_EMAIL", ...(offline ? [] : ["CLOUDFLARE_API_TOKEN", "CLOUDFLARE_ACCOUNT_ID"])].filter((k) => !env[k]);
if (missing.length) fail(`Missing repository settings: ${missing.join(", ")}. See docs/deployment.md.`);
if (!/<[^@\s>]+@[^@\s>]+\.[a-z]{2,}>$|^[^@\s<>]+@[^@\s<>]+\.[a-z]{2,}$/i.test(env.MAIL_FROM)) {
  fail('MAIL_FROM should look like "Plyntiq <signin@your-domain.com>", on the domain you verified in Resend.');
}
if (!/^[^@\s<>]+@[^@\s<>]+\.[a-z]{2,}$/i.test(env.SUPPORT_EMAIL.trim())) {
  fail("SUPPORT_EMAIL should be one plain email address, like support@your-domain.com. Athletes see it in the app.");
}

const config = JSON.parse(stripJsonComments(readFileSync(path.join(here, "wrangler.jsonc"), "utf8")));
const workerName = config.name;
const dbConfig = config.d1_databases.find((d) => d.binding === "DB");

// 1. The app's address: a custom domain if APP_ORIGIN is set, otherwise the account's workers.dev address.
const origin = (env.APP_ORIGIN || (offline ? `https://${workerName}.example.workers.dev` : await workersDevOrigin())).trim().replace(/\/$/, "");
if (!/^https:\/\/[a-z0-9.-]+$/i.test(origin)) fail(`APP_ORIGIN must be an https:// address with no path, like https://app.example.com (got "${origin}").`);
const hostname = new URL(origin).hostname;
const customDomain = !hostname.endsWith(".workers.dev");
if (customDomain) await checkCustomDomain();

// 2. The D1 database: reuse the one named in wrangler.jsonc, or create it on the first deploy.
let databaseId = offline ? "11111111-2222-3333-4444-555555555555" : findDatabase(dbConfig.database_name);
if (!databaseId) {
  console.log(`Creating D1 database "${dbConfig.database_name}"…`);
  wrangler(["d1", "create", dbConfig.database_name]);
  databaseId = findDatabase(dbConfig.database_name);
  if (!databaseId) fail("The database was created but can't be found. Run the workflow again.");
}

const deployConfig = {
  ...config,
  d1_databases: config.d1_databases.map((d) => (d.binding === "DB" ? { ...d, database_id: databaseId } : d)),
  // A custom domain gets its DNS record and certificate from Cloudflare during the
  // deploy. The workers.dev address is then switched off, so the app has one address.
  ...(customDomain ? { routes: [{ pattern: hostname, custom_domain: true }], workers_dev: false, preview_urls: false } : {}),
  vars: { ...config.vars, ENVIRONMENT: "production", APP_ORIGIN: origin, BETTER_AUTH_URL: origin, MAIL_FROM: env.MAIL_FROM },
};
writeFileSync(path.join(here, "wrangler.deploy.json"), `${JSON.stringify(deployConfig, null, 2)}\n`);

// 3. Secrets: Resend's key every time; the session-signing secret only once, so
//    later deploys keep everyone signed in.
const secrets = { RESEND_API_KEY: env.RESEND_API_KEY };
if (offline || !existingSecrets().includes("BETTER_AUTH_SECRET")) {
  secrets.BETTER_AUTH_SECRET = randomBytes(32).toString("base64");
  console.log("Generated a new BETTER_AUTH_SECRET for this Worker (first deploy).");
}
writeFileSync(secretsFile, JSON.stringify(secrets), { mode: 0o600 });

console.log(`Ready to deploy "${workerName}" to ${origin} with database ${databaseId}.`);
if (env.GITHUB_OUTPUT) writeFileSync(env.GITHUB_OUTPUT, `origin=${origin}\nsecrets_file=${secretsFile}\n`, { flag: "a" });

function wrangler(args) {
  return execFileSync("npx", ["wrangler", ...args], { cwd: here, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
}

function findDatabase(name) {
  const list = JSON.parse(wrangler(["d1", "list", "--json"]));
  return list.find((d) => d.name === name)?.uuid ?? null;
}

function existingSecrets() {
  try {
    return JSON.parse(wrangler(["secret", "list", "--name", workerName, "--format", "json"])).map((s) => s.name);
  } catch {
    return []; // No Worker yet: this is the first deploy.
  }
}

/**
 * Stops the deploy if the custom domain is already used by something else.
 * Outside a terminal, `wrangler deploy` takes over an address without asking,
 * even one that serves another Worker or has its own DNS records, so a typo in
 * APP_ORIGIN could otherwise replace another site on the same domain.
 */
async function checkCustomDomain() {
  if (hostname.split(".").length < 3 || hostname.startsWith("www.")) {
    fail(`APP_ORIGIN is ${origin}, which looks like a whole website's address. Use a subdomain made for the app, like https://app.${hostname.replace(/^www\./, "")}.`);
  }
  if (offline) return;

  const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${env.CLOUDFLARE_ACCOUNT_ID}/workers/domains?hostname=${hostname}`, {
    headers: { authorization: `Bearer ${env.CLOUDFLARE_API_TOKEN}` },
  });
  const body = await res.json().catch(() => null);
  if (!res.ok || !Array.isArray(body?.result)) {
    fail(`Couldn't check whether ${hostname} is free (Cloudflare answered ${res.status}). Check the API token's permissions in docs/deployment.md.`);
  }
  const attached = body.result.find((d) => d.hostname === hostname);
  if (attached?.service === workerName) return; // Already ours: a later deploy.
  if (attached) fail(`${hostname} already belongs to another Worker, "${attached.service}". Nothing was changed. Set APP_ORIGIN to a free subdomain.`);

  for (const type of ["A", "AAAA", "CNAME"]) {
    const dns = await fetch(`https://cloudflare-dns.com/dns-query?name=${hostname}&type=${type}`, { headers: { accept: "application/dns-json" } });
    const answer = await dns.json().catch(() => null);
    // 0 = the name exists, 3 = it doesn't; anything else is no answer at all.
    if (!dns.ok || ![0, 3].includes(answer?.Status)) fail(`Couldn't look up ${hostname} to check that it's free. Run the workflow again in a few minutes.`);
    if (answer.Answer?.length) {
      fail(`${hostname} already points somewhere (a ${type} record, or a wildcard for the whole domain). Nothing was changed. Remove that record in Cloudflare's DNS settings if it isn't used, or set APP_ORIGIN to a free subdomain.`);
    }
  }
}

async function workersDevOrigin() {
  const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${env.CLOUDFLARE_ACCOUNT_ID}/workers/subdomain`, {
    headers: { authorization: `Bearer ${env.CLOUDFLARE_API_TOKEN}` },
  });
  const body = await res.json().catch(() => null);
  const sub = body?.result?.subdomain;
  if (!res.ok || !sub) {
    fail("Couldn't read your workers.dev address. Open Workers & Pages in the Cloudflare dashboard once to set it up, or set the APP_ORIGIN variable.");
  }
  return `https://${workerName}.${sub}.workers.dev`;
}

/** Removes // and /* *\/ comments outside strings, so wrangler.jsonc parses as JSON. */
function stripJsonComments(text) {
  let out = "";
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      let j = i + 1;
      while (j < text.length && text[j] !== '"') j += text[j] === "\\" ? 2 : 1;
      out += text.slice(i, j + 1);
      i = j;
    } else if (c === "/" && text[i + 1] === "/") {
      while (i < text.length && text[i] !== "\n") i++;
      out += "\n";
    } else if (c === "/" && text[i + 1] === "*") {
      i = text.indexOf("*/", i + 2) + 1;
    } else out += c;
  }
  return out.replace(/,(\s*[}\]])/g, "$1");
}

function fail(message) {
  console.error(`::error::${message}`);
  process.exit(1);
}
