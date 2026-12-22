import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { createTestClient, deleteAccount, registerUser, send, tokenFromMail, VALID_PROFILE } from "./helpers";

describe("data export", () => {
  it("exports the athlete's own data without credentials or tokens", async () => {
    const client = createTestClient();
    const { cookie, email } = await registerUser(client);
    await client.request("/api/me/profile", { method: "PUT", cookie, body: JSON.stringify(VALID_PROFILE) });

    const res = await client.request("/api/me/export", { cookie });
    expect(res.status).toBe(200);
    const text = await res.text();
    const body = JSON.parse(text) as { account: { email: string }; athleteProfile: { primarySportId: string } };
    expect(body.account.email).toBe(email);
    expect(body.athleteProfile.primarySportId).toBe("rugby_union");
    expect(text).not.toMatch(/password"|token|session/i);
  });

  it("includes the athlete's training records and none of another athlete's", async () => {
    const client = createTestClient();
    const alice = await registerUser(client);
    const bob = await registerUser(client);

    async function logEverything(cookie: string, label: string) {
      const exercise = await send(client, cookie, "POST", "/api/exercises", { name: `${label} lift`, category: "other", isLowerBody: false });
      const { exercise: ex } = (await exercise.json()) as { exercise: { id: string } };
      for (const [path, body] of [
        ["/api/workouts", { workoutDate: "2026-10-20", notes: label, sets: [{ exerciseId: ex.id, reps: 5, loadValue: 100, loadUnit: "kg" }] }],
        ["/api/conditioning", { sessionDate: "2026-10-20", type: "run", durationS: 600, sessionRpe: 5, notes: label }],
        ["/api/assessments", { definitionId: "sprint_20m", assessedOn: "2026-10-20", value: 3.2, unit: "s", method: "hand_timed", notes: label }],
      ] as const) {
        expect((await send(client, cookie, "POST", path, body)).status, path).toBe(201);
      }
    }
    await logEverything(alice.cookie, "alice");
    await logEverything(bob.cookie, "bob");

    const text = await (await client.request("/api/me/export", { cookie: alice.cookie })).text();
    const body = JSON.parse(text) as {
      exportFormatVersion: number;
      customExercises: { name: string; archivedAt: string | null }[];
      pagedSections: Record<string, string>;
      workouts?: unknown;
    };
    // v4: training records are paged in by the web app from their list endpoints.
    expect(body.exportFormatVersion).toBe(4);
    expect(body.customExercises).toEqual([expect.objectContaining({ name: "alice lift", archivedAt: null })]);
    expect(body.workouts).toBeUndefined();
    expect(body.pagedSections).toEqual({ workouts: "/api/workouts", conditioning: "/api/conditioning", assessmentResults: "/api/assessments" });
    for (const path of Object.values(body.pagedSections)) {
      const page = await (await send(client, alice.cookie, "GET", `${path}?limit=100`)).text();
      expect(page, path).toContain("alice");
      expect(page, path).not.toContain("bob");
    }
    expect(text).not.toContain("bob");
    expect(text).not.toContain(bob.body.user.id);
    expect(text).not.toMatch(/"(password|token|accessToken|refreshToken|idToken|sessions?)"s*:/i);
    const sessionToken = decodeURIComponent(alice.cookie.split("=")[1]!).split(".")[0]!;
    expect(text).not.toContain(sessionToken);
  });
});

describe("account deletion", () => {
  it("emails a link and deletes everything once it's opened in the signed-in browser", async () => {
    const client = createTestClient();
    const { cookie, body, email } = await registerUser(client);
    const userId = body.user.id;
    await client.request("/api/me/profile", { method: "PUT", cookie, body: JSON.stringify(VALID_PROFILE) });

    const res = await deleteAccount(client, cookie, email);
    expect(res.status).toBe(200);
    const mail = client.mailer.sent.filter((m) => m.to === email).at(-1)!;
    expect(mail.text).toContain(`${env.APP_ORIGIN}/account/delete#token=`);

    for (const table of ["users", "athlete_profiles", "sessions", "accounts"]) {
      const column = table === "users" ? "id" : "user_id";
      const row = await env.DB.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE ${column} = ?`)
        .bind(userId)
        .first<{ n: number }>();
      expect(row?.n, table).toBe(0);
    }
    expect((await client.request("/api/me", { cookie })).status).toBe(401);
  });

  it("only asks by email: the request alone deletes nothing", async () => {
    const client = createTestClient();
    const { cookie } = await registerUser(client);
    const res = await client.request("/api/auth/delete-user", { method: "POST", cookie, body: "{}" });
    expect(res.status).toBe(200);
    expect((await client.request("/api/me", { cookie })).status).toBe(200);
  });

  it("does nothing when the link is opened without the athlete's session, and keeps the link usable", async () => {
    const client = createTestClient();
    const { cookie, email } = await registerUser(client);
    await client.request("/api/auth/delete-user", { method: "POST", cookie, body: "{}" });
    const token = encodeURIComponent(tokenFromMail(client, email));
    // A mail scanner or someone else opening the link: no session cookie.
    expect((await client.request(`/api/auth/delete-user/callback?token=${token}`)).status).toBeGreaterThanOrEqual(400);
    expect((await client.request("/api/me", { cookie })).status).toBe(200);
    expect((await client.request(`/api/auth/delete-user/callback?token=${token}`, { cookie })).status).toBe(200);
    expect((await client.request("/api/me", { cookie })).status).toBe(401);
  });
});
