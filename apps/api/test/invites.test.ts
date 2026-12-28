import { env } from "cloudflare:test";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app";
import { EMAILS_PER_DAY, SIGN_IN_EMAILS_PER_ADDRESS } from "../src/lib/limits";
import { codeFromMail, cookieFrom, countRows, createTestClient, deleteAccount, invite, registerUser, signInWithLink, type TestClient, tokenFromMail, uniqueEmail } from "./helpers";

const DAY_MS = 86_400_000;
const today = () => Math.floor(Date.now() / DAY_MS);

const requestLink = (client: TestClient, email: string) =>
  client.request("/api/auth/sign-in/magic-link", { method: "POST", body: JSON.stringify({ email, name: "Test Athlete" }) });
const openLink = (client: TestClient, email: string) => client.request(`/api/auth/magic-link/verify?token=${encodeURIComponent(tokenFromMail(client, email))}`);
const uninvite = (email: string) => env.DB.prepare("DELETE FROM invites WHERE email = ?").bind(email).run();

async function setEmailsSentToday(count: number) {
  await env.DB.prepare("INSERT OR REPLACE INTO usage_counters (key, count, expires_at) VALUES (?, ?, ?)")
    .bind(`emails:${today()}`, count, (today() + 1) * DAY_MS)
    .run();
}
const emailsSentToday = async () =>
  (await env.DB.prepare("SELECT count FROM usage_counters WHERE key = ?").bind(`emails:${today()}`).first<{ count: number }>())?.count ?? 0;

beforeEach(async () => {
  await env.DB.prepare("DELETE FROM usage_counters").run();
});

describe("invite list", () => {
  it("lets an invited email create an account", async () => {
    const client = createTestClient();
    expect((await signInWithLink(client, uniqueEmail())).status).toBe(200);
  });

  it("sends nothing to a stranger, but answers exactly as it does for someone invited", async () => {
    const client = createTestClient();
    const stranger = uniqueEmail("stranger");
    const invited = uniqueEmail("invited");
    await invite(invited);
    const a = await requestLink(client, stranger);
    const b = await requestLink(client, invited);
    expect(a.status).toBe(200);
    expect(b.status).toBe(200);
    expect(await a.json()).toEqual(await b.json());
    expect(client.mailer.sent.map((m) => m.to)).toEqual([invited]);
    expect(await countRows("users", "email = ?", stranger)).toBe(0);
  });

  it("answers before the email is sent, so a slow answer can't give away who is invited", async () => {
    const email = uniqueEmail();
    await invite(email);
    let release!: () => void;
    const slow = new Promise<void>((resolve) => (release = resolve));
    const send = vi.fn(() => slow);
    const work: Promise<unknown>[] = [];
    const app = createApp({ mailer: () => ({ send }), background: (w) => work.push(w) });
    const res = await app.fetch(
      new Request("http://localhost/api/auth/sign-in/magic-link", {
        method: "POST",
        headers: { "content-type": "application/json", origin: env.APP_ORIGIN, "cf-connecting-ip": "203.0.113.30" },
        body: JSON.stringify({ email }),
      }),
      env,
    );
    expect(res.status).toBe(200); // the email hasn't finished sending yet
    release();
    await Promise.all(work);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("still lets an existing athlete in without an invite", async () => {
    const client = createTestClient();
    const { email, body } = await registerUser(client);
    await uninvite(email);
    await requestLink(client, email);
    const again = await openLink(client, email);
    expect(again.status).toBe(200);
    expect(((await again.json()) as { user: { id: string } }).user.id).toBe(body.user.id);
  });

  it("ignores capitals and stray spaces in the list and in the form", async () => {
    const client = createTestClient();
    const email = uniqueEmail();
    await invite(`  ${email.toUpperCase()} `);
    await requestLink(client, email);
    expect((await openLink(client, email)).status).toBe(200);
  });

  it("refuses a new account if the invite was taken back after the email went out", async () => {
    const client = createTestClient();
    const email = uniqueEmail();
    await invite(email);
    await requestLink(client, email);
    await uninvite(email);
    const byLink = await openLink(client, email);
    expect(cookieFrom(byLink)).not.toContain("session_token=");
    const byCode = await client.request("/api/auth/sign-in/email-otp", { method: "POST", body: JSON.stringify({ email, otp: codeFromMail(client, email) }) });
    expect(byCode.status).toBe(403);
    expect(cookieFrom(byCode)).not.toContain("session_token=");
    expect(await countRows("users", "email = ?", email)).toBe(0);
  });

  it("forgets the invite when the account is deleted", async () => {
    const client = createTestClient();
    const { cookie, email } = await registerUser(client);
    expect(await countRows("invites", "email = ?", email)).toBe(1);
    expect((await deleteAccount(client, cookie, email)).status).toBe(200);
    expect(await countRows("invites", "email = ?", email)).toBe(0);
  });
});

describe("daily email limits", () => {
  it("count each email sent, and nothing for strangers", async () => {
    const client = createTestClient();
    const email = uniqueEmail();
    await invite(email);
    await requestLink(client, email);
    await requestLink(client, uniqueEmail("stranger"));
    expect(await emailsSentToday()).toBe(1);
  });

  it("stop sign-in emails before Resend's own limit, with the same answer for everyone", async () => {
    const client = createTestClient();
    const email = uniqueEmail();
    await invite(email);
    await setEmailsSentToday(EMAILS_PER_DAY.signIn - 1);
    expect((await requestLink(client, email)).status).toBe(200); // the last one today
    for (const address of [email, uniqueEmail("stranger")]) {
      const res = await requestLink(client, address);
      expect(res.status).toBe(503);
      expect((await res.json()) as unknown).toMatchObject({ code: "DAILY_EMAIL_LIMIT" });
    }
    expect(client.mailer.sent).toHaveLength(1);
    expect(await emailsSentToday()).toBe(EMAILS_PER_DAY.signIn);
  });

  it("start again the next day", async () => {
    const client = createTestClient();
    const email = uniqueEmail();
    await invite(email);
    await env.DB.prepare("INSERT INTO usage_counters (key, count, expires_at) VALUES (?, ?, ?)")
      .bind(`emails:${today() - 1}`, EMAILS_PER_DAY.all, today() * DAY_MS)
      .run();
    expect((await requestLink(client, email)).status).toBe(200);
    expect(client.mailer.sent).toHaveLength(1);
    // Yesterday's counter is cleared away.
    expect(await countRows("usage_counters", "key = ?", `emails:${today() - 1}`)).toBe(0);
  });

  it("keep a few emails back for account deletion", async () => {
    const client = createTestClient();
    const { cookie, email } = await registerUser(client);
    const askToDelete = () => client.request("/api/auth/delete-user", { method: "POST", cookie, body: "{}" });
    await setEmailsSentToday(EMAILS_PER_DAY.signIn);
    expect((await askToDelete()).status).toBe(200);
    expect(client.mailer.sent.at(-1)).toMatchObject({ to: email, subject: expect.stringMatching(/deleting/) });
    await setEmailsSentToday(EMAILS_PER_DAY.all);
    const sent = client.mailer.sent.length;
    expect((await askToDelete()).status).toBe(503);
    expect(client.mailer.sent).toHaveLength(sent);
  });

  it("stop one address from using up the day, from any number of networks", async () => {
    const client = createTestClient();
    const email = uniqueEmail();
    await invite(email);
    for (const address of [email, uniqueEmail("stranger")]) {
      for (let i = 0; i < SIGN_IN_EMAILS_PER_ADDRESS; i++) expect((await requestLink(client, address)).status).toBe(200);
      const res = await requestLink(client, address);
      expect(res.status).toBe(429);
      expect((await res.json()) as unknown).toMatchObject({ code: "ADDRESS_LIMIT" });
    }
    expect(client.mailer.sent).toHaveLength(SIGN_IN_EMAILS_PER_ADDRESS);
    // The counters hold no readable email.
    expect(await countRows("usage_counters", "key LIKE ?", "%@%")).toBe(0);
  });
});
