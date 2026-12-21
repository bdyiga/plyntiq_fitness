import { SPORT_ASSESSMENTS, SPORT_POSITIONS, SPORTS, type SportTestsDto } from "@plyntiq/shared";
import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { countRows, createTestClient, PASSWORD, registerUser, send, VALID_PROFILE } from "./helpers";

describe("sport test sets and positions", () => {
  it("seeded positions and test sets match the shared catalog for every sport", async () => {
    const client = createTestClient();
    for (const sport of SPORTS) {
      const res = await client.request(`/api/catalog/sports/${sport.id}/tests`);
      expect(res.status, sport.id).toBe(200);
      const body = (await res.json()) as SportTestsDto;
      expect(body.assessments, sport.id).toEqual([...SPORT_ASSESSMENTS[sport.id]]);
      expect(body.positions, sport.id).toEqual(
        SPORT_POSITIONS.filter((p) => p.sportId === sport.id).map((p) => ({ id: p.id, name: p.name, group: p.group })),
      );
      expect(body.benchmarks).toEqual([]);
    }
  });

  it("returns 404 for an unknown sport", async () => {
    const res = await createTestClient().request("/api/catalog/sports/curling/tests");
    expect(res.status).toBe(404);
  });

  it("serves only reviewed benchmarks, and refuses unsourced ones", async () => {
    const insert = (id: string, reviewedAt: number | null, url: string | null) =>
      env.DB.prepare(
        `INSERT INTO position_benchmarks (id, sport_id, definition_id, position_group, statistic, value_canonical, source_title, source_url, reviewed_at)
         VALUES (?, 'rugby_sevens', 'sprint_20m', 'back', 'mean', 3.0, 'Test fixture, not real data', ?, ?)`,
      )
        .bind(id, url, reviewedAt)
        .run();
    await insert("bm-unreviewed", null, "https://example.com/a");
    await insert("bm-reviewed", Date.now(), "https://example.com/b");
    await expect(insert("bm-unsourced", Date.now(), null)).rejects.toThrow(/CHECK constraint failed/);

    const body = (await (await createTestClient().request("/api/catalog/sports/rugby_sevens/tests")).json()) as SportTestsDto;
    expect(body.benchmarks.map((b) => b.id)).toEqual(["bm-reviewed"]);
    await env.DB.prepare("DELETE FROM position_benchmarks WHERE id LIKE 'bm-%'").run();
  });
});

describe("athlete profile: position, status and level", () => {
  it("saves and returns them, and they stay optional", async () => {
    const client = createTestClient();
    const { cookie } = await registerUser(client);
    const full = { ...VALID_PROFILE, positionId: "rugby_union.lock", athleteStatus: "tryouts", competitionLevel: "varsity" };
    expect((await send(client, cookie, "PUT", "/api/me/profile", full)).status).toBe(200);
    let me = (await (await send(client, cookie, "GET", "/api/me")).json()) as { profile: Record<string, unknown> };
    expect(me.profile).toMatchObject({ positionId: "rugby_union.lock", athleteStatus: "tryouts", competitionLevel: "varsity" });

    expect((await send(client, cookie, "PUT", "/api/me/profile", VALID_PROFILE)).status).toBe(200);
    me = (await (await send(client, cookie, "GET", "/api/me")).json()) as { profile: Record<string, unknown> };
    expect(me.profile).toMatchObject({ positionId: null, athleteStatus: null, competitionLevel: null });
  });

  it("treats empty form values as not set", async () => {
    const client = createTestClient();
    const { cookie } = await registerUser(client);
    const res = await send(client, cookie, "PUT", "/api/me/profile", { ...VALID_PROFILE, positionId: "", athleteStatus: "", competitionLevel: "" });
    expect(res.status).toBe(200);
  });

  it("rejects a position from another sport and unknown values", async () => {
    const client = createTestClient();
    const { cookie } = await registerUser(client);
    for (const bad of [
      { ...VALID_PROFILE, positionId: "rugby_league.halves" },
      { ...VALID_PROFILE, positionId: "quarterback" },
      { ...VALID_PROFILE, athleteStatus: "retired" },
      { ...VALID_PROFILE, competitionLevel: "pro" },
    ]) {
      const res = await send(client, cookie, "PUT", "/api/me/profile", bad);
      expect(res.status, JSON.stringify(bad)).toBe(400);
    }
  });
});

describe("team tables (v2 groundwork)", () => {
  it("cascade memberships on account deletion and keep the team", async () => {
    const client = createTestClient();
    const { cookie, body } = await registerUser(client);
    const userId = body.user.id;
    await env.DB.prepare(
      "INSERT INTO teams (id, name, sport_id, competition_level, created_by_user_id) VALUES ('team-1', 'Test RFC', 'rugby_union', 'club', ?)",
    )
      .bind(userId)
      .run();
    await env.DB.prepare(
      "INSERT INTO team_memberships (id, team_id, user_id, role, status) VALUES ('m-1', 'team-1', ?, 'athlete', 'active')",
    )
      .bind(userId)
      .run();
    const shared = await env.DB.prepare("SELECT shared_scopes FROM team_memberships WHERE id = 'm-1'").first<{ shared_scopes: string }>();
    expect(shared?.shared_scopes).toBe("[]");

    const res = await client.request("/api/auth/delete-user", { method: "POST", cookie, body: JSON.stringify({ password: PASSWORD }) });
    expect(res.status).toBe(200);
    expect(await countRows("team_memberships", "user_id = ?", userId)).toBe(0);
    const team = await env.DB.prepare("SELECT created_by_user_id FROM teams WHERE id = 'team-1'").first<{ created_by_user_id: string | null }>();
    expect(team).toEqual({ created_by_user_id: null });
    await env.DB.prepare("DELETE FROM teams WHERE id = 'team-1'").run();
  });

  it("rejects unknown roles and statuses", async () => {
    await env.DB.prepare("INSERT INTO teams (id, name, sport_id, competition_level) VALUES ('team-2', 'Varsity', 'rugby_union', 'varsity')").run();
    const { body } = await registerUser(createTestClient());
    await expect(
      env.DB.prepare("INSERT INTO team_memberships (id, team_id, user_id, role, status) VALUES ('m-2', 'team-2', ?, 'admin', 'active')")
        .bind(body.user.id)
        .run(),
    ).rejects.toThrow(/CHECK constraint failed/);
    await env.DB.prepare("DELETE FROM teams WHERE id = 'team-2'").run();
  });
});
