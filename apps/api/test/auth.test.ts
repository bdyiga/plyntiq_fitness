import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { CONSENT, cookieFrom, createTestClient, registerUser, send, signInWithLink, tokenFromMail, uniqueEmail, VALID_PROFILE } from "./helpers";

const requestLink = (client: ReturnType<typeof createTestClient>, email: string, headers: Record<string, string> = {}) =>
  client.request("/api/auth/sign-in/magic-link", { method: "POST", headers, body: JSON.stringify({ email, name: "Test Athlete" }) });

describe("sign-in links", () => {
  it("emails a link to the web app, not to the API, and stores only a hash of the token", async () => {
    const client = createTestClient();
    const email = uniqueEmail();
    expect((await requestLink(client, email)).status).toBe(200);
    const message = client.mailer.sent.find((m) => m.to === email)!;
    expect(message.subject).toMatch(/sign-in link/i);
    expect(message.text).toContain(`${env.APP_ORIGIN}/auth/link#token=`);
    const token = tokenFromMail(client, email);
    const stored = await env.DB.prepare("SELECT identifier, value FROM verifications").all<{ identifier: string; value: string }>();
    expect(JSON.stringify(stored.results)).not.toContain(token);
  });

  it("creates the account on first use and sets an HTTP-only, SameSite=Lax session cookie", async () => {
    const client = createTestClient();
    const res = await signInWithLink(client, uniqueEmail());
    expect(res.status).toBe(200);
    const sessionCookie = res.headers.getSetCookie().find((c) => c.includes("session_token"));
    expect(sessionCookie).toMatch(/HttpOnly/i);
    expect(sessionCookie).toMatch(/SameSite=Lax/i);
  });

  it("signs an existing athlete back in to the same account", async () => {
    const client = createTestClient();
    const first = await registerUser(client);
    const again = await signInWithLink(client, first.email);
    const body = (await again.json()) as { user: { id: string } };
    expect(body.user.id).toBe(first.body.user.id);
  });

  it("works only once", async () => {
    const client = createTestClient();
    const email = uniqueEmail();
    await requestLink(client, email);
    const token = encodeURIComponent(tokenFromMail(client, email));
    expect((await client.request(`/api/auth/magic-link/verify?token=${token}`)).status).toBe(200);
    const reused = await client.request(`/api/auth/magic-link/verify?token=${token}&callbackURL=/dashboard&errorCallbackURL=/login`);
    expect(reused.status).toBe(302);
    expect(reused.headers.get("location")).toMatch(/\/login\?error=/);
    expect(cookieFrom(reused)).not.toContain("session_token=");
  });

  it("answers the same way for new and known emails", async () => {
    const client = createTestClient();
    const known = await registerUser(client);
    const a = await requestLink(client, known.email);
    const b = await requestLink(client, uniqueEmail("nobody"));
    expect(a.status).toBe(b.status);
    expect(await a.json()).toEqual(await b.json());
  });

  it("never exposes the session token to JavaScript in response bodies", async () => {
    const client = createTestClient();
    const verify = await signInWithLink(client, uniqueEmail());
    const cookie = cookieFrom(verify.clone());
    const session = await client.request("/api/auth/get-session", { cookie });
    for (const res of [verify, session]) {
      const body = (await res.json()) as { token?: string; session?: { token?: string } };
      expect(body.token).toBeUndefined();
      expect(body.session?.token).toBeUndefined();
    }
  });

  it("no longer offers password sign-up or sign-in", async () => {
    const client = createTestClient();
    const body = JSON.stringify({ name: "A", email: uniqueEmail(), password: "correct-horse-battery-staple" });
    expect((await client.request("/api/auth/sign-up/email", { method: "POST", body })).status).toBeGreaterThanOrEqual(400);
    expect((await client.request("/api/auth/sign-in/email", { method: "POST", body })).status).toBeGreaterThanOrEqual(400);
  });

  it("rejects link requests from an untrusted origin", async () => {
    const client = createTestClient();
    expect((await requestLink(client, uniqueEmail(), { origin: "https://evil.example" })).status).toBe(403);
  });

  it("rate-limits link requests from one IP, since each one sends an email", async () => {
    const client = createTestClient();
    const statuses: number[] = [];
    for (let i = 0; i < 7; i++) statuses.push((await requestLink(client, uniqueEmail(), { "cf-connecting-ip": "203.0.113.7" })).status);
    expect(statuses.slice(0, 5).every((s) => s === 200)).toBe(true);
    expect(statuses.at(-1)).toBe(429);
  });

  it("invalidates the session on sign-out", async () => {
    const client = createTestClient();
    const { cookie } = await registerUser(client);
    expect((await client.request("/api/me", { cookie })).status).toBe(200);
    const out = await client.request("/api/auth/sign-out", { method: "POST", cookie, body: "{}" });
    expect(out.status).toBe(200);
    expect((await client.request("/api/me", { cookie })).status).toBe(401);
  });
});

describe("age and privacy confirmation", () => {
  it("holds training data back until the athlete confirms", async () => {
    const client = createTestClient();
    const { cookie } = await registerUser(client, uniqueEmail(), { consent: false });

    const me = (await (await client.request("/api/me", { cookie })).json()) as { user: { consentRequired: boolean } };
    expect(me.user.consentRequired).toBe(true);
    for (const [method, path, body] of [
      ["PUT", "/api/me/profile", VALID_PROFILE],
      ["GET", "/api/workouts", undefined],
      ["GET", "/api/me/shares", undefined],
    ] as const) {
      const res = await send(client, cookie, method, path, body);
      expect(res.status, path).toBe(403);
      expect(((await res.json()) as { error: { code: string } }).error.code).toBe("consent_required");
    }
    // Their own account stays reachable: export works before confirming.
    expect((await client.request("/api/me/export", { cookie })).status).toBe(200);

    expect((await send(client, cookie, "POST", "/api/me/consent", CONSENT)).status).toBe(200);
    const after = (await (await client.request("/api/me", { cookie })).json()) as { user: { consentRequired: boolean } };
    expect(after.user.consentRequired).toBe(false);
    expect((await send(client, cookie, "PUT", "/api/me/profile", VALID_PROFILE)).status).toBe(200);
  });

  it("refuses a confirmation without 18+ or with an old privacy notice", async () => {
    const client = createTestClient();
    const { cookie } = await registerUser(client, uniqueEmail(), { consent: false });
    expect((await send(client, cookie, "POST", "/api/me/consent", { ...CONSENT, adultConfirmed: false })).status).toBe(400);
    expect((await send(client, cookie, "POST", "/api/me/consent", { ...CONSENT, privacyPolicyVersion: "2000-01-01" })).status).toBe(400);
  });

  it("can't be set through the sign-in request", async () => {
    const client = createTestClient();
    const email = uniqueEmail();
    await client.request("/api/auth/sign-in/magic-link", {
      method: "POST",
      body: JSON.stringify({ email, name: "A", adultConfirmed: true, privacyPolicyVersion: CONSENT.privacyPolicyVersion }),
    });
    const verify = await client.request(`/api/auth/magic-link/verify?token=${encodeURIComponent(tokenFromMail(client, email))}`);
    const me = (await (await client.request("/api/me", { cookie: cookieFrom(verify) })).json()) as { user: { consentRequired: boolean } };
    expect(me.user.consentRequired).toBe(true);
  });
});
