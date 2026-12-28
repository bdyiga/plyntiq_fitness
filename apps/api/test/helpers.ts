import { PRIVACY_POLICY_VERSION } from "@plyntiq/shared";
import { env } from "cloudflare:test";
import { createApp } from "../src/app";
import { MemoryMailer } from "../src/lib/mailer";

export const ORIGIN = env.APP_ORIGIN;

export function createTestClient() {
  const mailer = new MemoryMailer();
  const pending: Promise<unknown>[] = [];
  const app = createApp({ mailer: () => mailer, background: (work) => pending.push(work) });

  async function request(path: string, init: RequestInit & { cookie?: string } = {}) {
    const headers = new Headers(init.headers);
    if (!headers.has("origin")) headers.set("origin", ORIGIN);
    // Distinct client IP per request so auth rate limits don't couple tests;
    // rate-limit tests set a fixed cf-connecting-ip explicitly.
    if (!headers.has("cf-connecting-ip")) headers.set("cf-connecting-ip", nextTestIp());
    if (init.body && !headers.has("content-type")) headers.set("content-type", "application/json");
    if (init.cookie) headers.set("cookie", init.cookie);
    const res = await app.fetch(new Request(`http://localhost${path}`, { ...init, headers }), env);
    await Promise.all(pending.splice(0)); // sign-in emails go out after the response
    return res;
  }

  return { app, mailer, request };
}

export type TestClient = ReturnType<typeof createTestClient>;

let ipCounter = 0;
function nextTestIp() {
  ipCounter += 1;
  return `198.18.${Math.floor(ipCounter / 250) % 250}.${(ipCounter % 250) + 1}`;
}

let counter = 0;
export function uniqueEmail(label = "athlete") {
  counter += 1;
  return `${label}-${Date.now()}-${counter}@example.com`;
}

/** Pulls the token out of the newest emailed link to `email` (`/auth/link#token=…` or `/account/delete#token=…`). */
export function tokenFromMail(client: TestClient, email: string): string {
  const message = client.mailer.sent.filter((m) => m.to === email).at(-1);
  if (!message) throw new Error(`no email sent to ${email}`);
  const link = message.text.match(/https?:\/\/\S+/)![0];
  return decodeURIComponent(new URL(link).hash.replace(/^#token=/, ""));
}

/** Pulls the 6-digit code out of the newest sign-in email to `email`. */
export function codeFromMail(client: TestClient, email: string): string {
  const code = client.mailer.sent.filter((m) => m.to === email).at(-1)?.text.match(/asked for it: (\d{6})\b/)?.[1];
  if (!code) throw new Error(`no code emailed to ${email}`);
  return code;
}

/** Adds an email to the invite list, as the owner does in the Cloudflare dashboard. */
export async function invite(email: string) {
  await env.DB.prepare("INSERT OR IGNORE INTO invites (email) VALUES (?)").bind(email).run();
}

/** Invites an email, asks for a sign-in link and opens it, as the web app does. Returns the response that sets the session cookie. */
export async function signInWithLink(client: TestClient, email: string, name = "Test Athlete") {
  await invite(email);
  const requested = await client.request("/api/auth/sign-in/magic-link", { method: "POST", body: JSON.stringify({ email, name }) });
  if (requested.status !== 200) throw new Error(`link request failed: ${requested.status} ${await requested.text()}`);
  return client.request(`/api/auth/magic-link/verify?token=${encodeURIComponent(tokenFromMail(client, email))}`);
}

export const CONSENT = { adultConfirmed: true, privacyPolicyVersion: PRIVACY_POLICY_VERSION };

/** Turns Set-Cookie response headers into a Cookie request header. */
export function cookieFrom(res: Response): string {
  return res.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
}

/**
 * Creates an athlete the way the app does: sign-in link, then the 18+ and
 * privacy confirmation (pass `consent: false` to stop before it).
 */
export async function registerUser(client: TestClient, email = uniqueEmail(), { consent = true } = {}) {
  const res = await signInWithLink(client, email);
  if (res.status !== 200) throw new Error(`sign-in link failed: ${res.status} ${await res.text()}`);
  const cookie = cookieFrom(res);
  const body = (await res.json()) as { user: { id: string } };
  if (consent) {
    const ok = await client.request("/api/me/consent", { method: "POST", cookie, body: JSON.stringify(CONSENT) });
    if (ok.status !== 200) throw new Error(`consent failed: ${ok.status} ${await ok.text()}`);
  }
  return { email, cookie, body };
}

/** Deletes the account through the emailed link, as the web app does. */
export async function deleteAccount(client: TestClient, cookie: string, email: string) {
  const requested = await client.request("/api/auth/delete-user", { method: "POST", cookie, body: "{}" });
  if (requested.status !== 200) throw new Error(`delete request failed: ${requested.status} ${await requested.text()}`);
  return client.request(`/api/auth/delete-user/callback?token=${encodeURIComponent(tokenFromMail(client, email))}`, { cookie });
}

export const VALID_PROFILE = {
  primarySportId: "rugby_union",
  primaryGoalId: "acceleration",
  preferredWeightUnit: "kg",
  preferredDistanceUnit: "m",
};

/** JSON request as a signed-in user. */
export function send(client: TestClient, cookie: string, method: string, path: string, body?: unknown) {
  return client.request(path, { method, cookie, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
}

/** Counts rows matching `where` (test-only raw SQL; never interpolate user input). */
export async function countRows(table: string, where: string, ...binds: unknown[]) {
  const row = await env.DB.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE ${where}`)
    .bind(...binds)
    .first<{ n: number }>();
  return row?.n ?? 0;
}
