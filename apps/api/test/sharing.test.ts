import type { CreatedShareLinkDto, SharedViewDto, ShareLinkDto } from "@plyntiq/shared";
import { MAX_ACTIVE_SHARE_LINKS } from "@plyntiq/shared";
import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { networkOf, SHARE_VIEWS_PER_MINUTE } from "../src/lib/limits";
import { countRows, createTestClient, deleteAccount, registerUser, send, type TestClient, VALID_PROFILE } from "./helpers";

const SHARE = { label: "Coach Ruiz", scopes: ["assessments", "profile"], expiresInDays: 90 };

async function setUpAthlete(client: TestClient) {
  const athlete = await registerUser(client);
  const { cookie } = athlete;
  await send(client, cookie, "PUT", "/api/me/profile", { ...VALID_PROFILE, positionId: "rugby_union.centre", athleteStatus: "on_team", competitionLevel: "club", benchmarkSex: "female" });
  await send(client, cookie, "POST", "/api/workouts", {
    workoutDate: "2026-12-01",
    notes: "private workout note",
    sets: [{ exerciseId: "back_squat", reps: 5, loadValue: 120, loadUnit: "kg" }],
  });
  await send(client, cookie, "POST", "/api/conditioning", {
    sessionDate: "2026-12-02",
    type: "intervals",
    durationS: 1200,
    sessionRpe: 7,
    notes: "private conditioning note",
  });
  await send(client, cookie, "POST", "/api/assessments", {
    definitionId: "sprint_20m",
    assessedOn: "2026-12-03",
    value: 3.05,
    unit: "s",
    method: "timing_gates",
    notes: "private assessment note",
  });
  return athlete;
}

async function createShare(client: TestClient, cookie: string, body: unknown = SHARE) {
  const res = await send(client, cookie, "POST", "/api/me/shares", body);
  expect(res.status, await res.clone().text()).toBe(201);
  return (await res.json()) as CreatedShareLinkDto;
}

/** Opens a share as an anonymous coach (no cookie). */
function view(client: TestClient, path: string) {
  return client.request(`/api${path}`);
}

describe("coach share links", () => {
  it("requires a session to list, create, change or delete links", async () => {
    const client = createTestClient();
    expect((await client.request("/api/me/shares")).status).toBe(401);
    expect((await client.request("/api/me/shares", { method: "POST", body: JSON.stringify(SHARE) })).status).toBe(401);
    expect((await client.request("/api/me/shares/x", { method: "PATCH", body: JSON.stringify({ label: "a" }) })).status).toBe(401);
    expect((await client.request("/api/me/shares/x", { method: "DELETE" })).status).toBe(401);
  });

  it("creates a link, returns the token once and stores only its hash", async () => {
    const client = createTestClient();
    const { cookie, body } = await setUpAthlete(client);
    const created = await createShare(client, cookie);
    expect(created.path).toMatch(/^\/share\/[A-Za-z0-9_-]{43}$/);
    expect(created.share).toMatchObject({ label: "Coach Ruiz", scopes: ["assessments", "profile"], viewCount: 0 });
    const days = (Date.parse(created.share.expiresAt) - Date.parse(created.share.createdAt)) / 86_400_000;
    expect(days).toBeCloseTo(90, 5);

    const token = created.path.split("/").pop()!;
    const row = await env.DB.prepare("SELECT token_hash FROM share_links WHERE user_id = ?")
      .bind(body.user.id)
      .first<{ token_hash: string }>();
    expect(row?.token_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(row?.token_hash).not.toContain(token);

    const list = (await (await send(client, cookie, "GET", "/api/me/shares")).json()) as { shares: ShareLinkDto[] };
    expect(list.shares).toHaveLength(1);
    expect(JSON.stringify(list)).not.toContain(token);
    expect(JSON.stringify(list)).not.toContain(row!.token_hash);
  });

  it("shows a coach only the chosen scopes, without notes, IDs or email", async () => {
    const client = createTestClient();
    const { cookie, email, body } = await setUpAthlete(client);
    const { path } = await createShare(client, cookie);

    const res = await view(client, path);
    expect(res.status).toBe(200);
    expect(res.headers.get("x-robots-tag")).toMatch(/noindex/);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const text = await res.text();
    const shared = JSON.parse(text) as SharedViewDto;
    expect(shared.athleteName).toBe("Test Athlete");
    expect(shared.profile).toEqual({
      primarySportId: "rugby_union",
      primaryGoalId: "acceleration",
      positionId: "rugby_union.centre",
      athleteStatus: "on_team",
      competitionLevel: "club",
      benchmarkSex: "female",
    });
    expect(shared.assessments).toEqual([
      expect.objectContaining({ definitionId: "sprint_20m", value: 3.05, method: "timing_gates" }),
    ]);
    expect(shared.workouts).toBeNull();
    expect(shared.conditioning).toBeNull();
    expect(text).not.toContain("private");
    expect(text).not.toContain(email);
    expect(text).not.toContain(body.user.id);
    expect(text).not.toMatch(/"id"\s*:/);
  });

  it("includes workouts and conditioning when chosen", async () => {
    const client = createTestClient();
    const { cookie } = await setUpAthlete(client);
    const { path } = await createShare(client, cookie, { ...SHARE, scopes: ["workouts", "conditioning"] });
    const shared = (await (await view(client, path)).json()) as SharedViewDto;
    expect(shared.profile).toBeNull();
    expect(shared.assessments).toBeNull();
    expect(shared.workouts).toEqual([
      { workoutDate: "2026-12-01", sets: [expect.objectContaining({ exerciseName: "Back squat", reps: 5, loadKg: 120 })] },
    ]);
    expect(shared.conditioning).toEqual([expect.objectContaining({ type: "intervals", durationS: 1200, sessionRpe: 7 })]);
    expect(JSON.stringify(shared)).not.toContain("private");
  });

  it("counts views", async () => {
    const client = createTestClient();
    const { cookie } = await setUpAthlete(client);
    const { path } = await createShare(client, cookie);
    await view(client, path);
    await view(client, path);
    const { shares } = (await (await send(client, cookie, "GET", "/api/me/shares")).json()) as { shares: ShareLinkDto[] };
    expect(shares[0]!.viewCount).toBe(2);
    expect(shares[0]!.lastViewedAt).not.toBeNull();
  });

  it("changes scopes and label; a narrowed link stops showing the removed data", async () => {
    const client = createTestClient();
    const { cookie } = await setUpAthlete(client);
    const { path, share } = await createShare(client, cookie);
    const res = await send(client, cookie, "PATCH", `/api/me/shares/${share.id}`, { label: "Coach R", scopes: ["profile"] });
    expect(res.status).toBe(200);
    const shared = (await (await view(client, path)).json()) as SharedViewDto;
    expect(shared.label).toBe("Coach R");
    expect(shared.assessments).toBeNull();
    expect(shared.profile).not.toBeNull();
  });

  it("stops working as soon as the athlete turns it off", async () => {
    const client = createTestClient();
    const { cookie } = await setUpAthlete(client);
    const { path, share } = await createShare(client, cookie);
    expect((await send(client, cookie, "DELETE", `/api/me/shares/${share.id}`)).status).toBe(204);
    expect((await view(client, path)).status).toBe(404);
    expect((await send(client, cookie, "DELETE", `/api/me/shares/${share.id}`)).status).toBe(404);
  });

  it("stops working after it expires and drops out of the list", async () => {
    const client = createTestClient();
    const { cookie, body } = await setUpAthlete(client);
    const { path } = await createShare(client, cookie);
    await env.DB.prepare("UPDATE share_links SET expires_at = ? WHERE user_id = ?")
      .bind(Date.now() - 1000, body.user.id)
      .run();
    expect((await view(client, path)).status).toBe(404);
    const { shares } = (await (await send(client, cookie, "GET", "/api/me/shares")).json()) as { shares: unknown[] };
    expect(shares).toHaveLength(0);
  });

  it("returns the same 404 for unknown and malformed tokens", async () => {
    const client = createTestClient();
    const unknown = await view(client, `/share/${"A".repeat(43)}`);
    const malformed = await view(client, "/share/not-a-token");
    expect(unknown.status).toBe(404);
    expect(malformed.status).toBe(404);
    expect(await unknown.json()).toEqual(await malformed.json());
  });

  it("stops one network after too many tries in a minute, and leaves others alone", async () => {
    const client = createTestClient();
    const { cookie } = await setUpAthlete(client);
    const { path } = await createShare(client, cookie);
    const from = (ip: string, p: string) => client.request(`/api${p}`, { headers: { "cf-connecting-ip": ip } });
    const guess = () => `/share/${crypto.randomUUID().replace(/-/g, "").padEnd(43, "A")}`;

    // The clock can pass into a new minute part-way, so allow for two windows.
    let last = await from("203.0.113.20", guess());
    for (let i = 0; i < SHARE_VIEWS_PER_MINUTE * 2 && last.status === 404; i++) last = await from("203.0.113.20", guess());
    expect(last.status).toBe(429);
    expect(last.headers.get("retry-after")).toBe("60");
    expect((await last.json()) as unknown).toMatchObject({ error: { code: "too_many_requests" } });
    expect((await from("203.0.113.21", path)).status).toBe(200);
  });

  it("counts a whole IPv6 /64 as one network", () => {
    expect(networkOf("2001:db8:1:2:aaaa::1")).toBe("2001:db8:1:2::/64");
    expect(networkOf("2001:0DB8:0001:0002:ffff:ffff:ffff:ffff")).toBe("2001:db8:1:2::/64");
    expect(networkOf("2001:db8::1")).toBe("2001:db8:0:0::/64");
    expect(networkOf("::1")).toBe("0:0:0:0::/64");
    expect(networkOf("203.0.113.9")).toBe("203.0.113.9");
  });

  it("never lets another athlete change or delete a link", async () => {
    const client = createTestClient();
    const alice = await setUpAthlete(client);
    const bob = await registerUser(client);
    const { path, share } = await createShare(client, alice.cookie);
    expect((await send(client, bob.cookie, "PATCH", `/api/me/shares/${share.id}`, { label: "mine" })).status).toBe(404);
    expect((await send(client, bob.cookie, "DELETE", `/api/me/shares/${share.id}`)).status).toBe(404);
    const bobList = (await (await send(client, bob.cookie, "GET", "/api/me/shares")).json()) as { shares: unknown[] };
    expect(bobList.shares).toHaveLength(0);
    expect((await view(client, path)).status).toBe(200);
  });

  it("validates input and rejects smuggled fields", async () => {
    const client = createTestClient();
    const { cookie } = await registerUser(client);
    for (const bad of [
      { ...SHARE, scopes: [] },
      { ...SHARE, scopes: ["notes"] },
      { ...SHARE, scopes: ["profile", "profile"] },
      { ...SHARE, label: "  " },
      { ...SHARE, expiresInDays: 0 },
      { ...SHARE, expiresInDays: 10_000 },
      { label: "Coach", scopes: ["profile"] },
      { ...SHARE, userId: "someone-else" },
      { ...SHARE, tokenHash: "abc" },
    ]) {
      expect((await send(client, cookie, "POST", "/api/me/shares", bad)).status, JSON.stringify(bad)).toBe(400);
    }
  });

  it(`allows at most ${MAX_ACTIVE_SHARE_LINKS} active links`, async () => {
    const client = createTestClient();
    const { cookie } = await registerUser(client);
    for (let i = 0; i < MAX_ACTIVE_SHARE_LINKS; i++) await createShare(client, cookie, { ...SHARE, label: `Coach ${i}` });
    expect((await send(client, cookie, "POST", "/api/me/shares", SHARE)).status).toBe(400);
  });

  it("rejects cross-origin writes", async () => {
    const client = createTestClient();
    const { cookie } = await registerUser(client);
    const res = await client.request("/api/me/shares", {
      method: "POST",
      cookie,
      headers: { origin: "https://evil.example" },
      body: JSON.stringify(SHARE),
    });
    expect(res.status).toBe(403);
  });

  it("is deleted with the account, and the link stops working", async () => {
    const client = createTestClient();
    const { cookie, body, email } = await setUpAthlete(client);
    const { path } = await createShare(client, cookie);
    const res = await deleteAccount(client, cookie, email);
    expect(res.status).toBe(200);
    expect(await countRows("share_links", "user_id = ?", body.user.id)).toBe(0);
    expect((await view(client, path)).status).toBe(404);
  });

  it("appears in the data export without its token or hash", async () => {
    const client = createTestClient();
    const { cookie, body } = await setUpAthlete(client);
    const { path } = await createShare(client, cookie);
    const text = await (await send(client, cookie, "GET", "/api/me/export")).text();
    const exported = JSON.parse(text) as { shareLinks: ShareLinkDto[] };
    expect(exported.shareLinks).toEqual([expect.objectContaining({ label: "Coach Ruiz" })]);
    expect(text).not.toContain(path.split("/").pop()!);
    const row = await env.DB.prepare("SELECT token_hash FROM share_links WHERE user_id = ?")
      .bind(body.user.id)
      .first<{ token_hash: string }>();
    expect(text).not.toContain(row!.token_hash);
  });
});
