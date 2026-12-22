import { APPROVED_BENCHMARKS, ASSESSMENT_DEFINITIONS, SPORT_ASSESSMENTS, SPORT_POSITIONS, SPORTS, type SportTestsDto } from "@plyntiq/shared";
import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { countRows, createTestClient, deleteAccount, registerUser, send, VALID_PROFILE } from "./helpers";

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
      // Only rugby union and league have reviewed benchmarks so far (the 8 studies approved Dec 22).
      if (sport.id === "rugby_sevens" || sport.id === "other") expect(body.benchmarks).toEqual([]);
    }
  });

  it("serves the approved benchmarks, each sourced, reviewed and in range", async () => {
    const rows = await env.DB.prepare("SELECT * FROM position_benchmarks").all<Record<string, string | number | null>>();
    expect(rows.results).toHaveLength(40);
    const studies = new Set(rows.results.map((r) => String(r.id).replace(/-\d+(-.*)?$/, "")));
    expect([...studies].sort()).toEqual(
      ["darralljones2016", "mcmahon2022", "sato2023", "scantlebury2022", "smart2013", "woodhouse2022", "yao2024", "zabaloy2021"],
    );
    for (const r of rows.results) {
      expect(r.reviewed_at, String(r.id)).not.toBeNull();
      expect(r.source_url ?? r.source_doi, String(r.id)).toBeTruthy();
      expect(r.sample_description, String(r.id)).toBeTruthy();
      expect([null, "male", "female"]).toContain(r.sex);
      const def = ASSESSMENT_DEFINITIONS.find((d) => d.id === r.definition_id)!;
      expect(Number(r.value_canonical)).toBeGreaterThanOrEqual(def.min);
      expect(Number(r.value_canonical)).toBeLessThanOrEqual(def.max);
      if (r.position_id) expect(SPORT_POSITIONS.find((p) => p.id === r.position_id)?.sportId, String(r.id)).toBe(r.sport_id);
    }
    // The shared copy (used by the demo) matches the seed exactly.
    const seeded = rows.results.map((r) => ({
      id: r.id, sportId: r.sport_id, definitionId: r.definition_id, positionId: r.position_id, positionGroup: r.position_group,
      competitionLevel: r.competition_level, sex: r.sex, statistic: r.statistic, valueCanonical: r.value_canonical,
      sourceTitle: r.source_title, sourceUrl: r.source_url, sourceDoi: r.source_doi, sampleDescription: r.sample_description,
    }));
    const byId = (a: { id: unknown }, b: { id: unknown }) => String(a.id).localeCompare(String(b.id));
    expect(seeded.sort(byId)).toEqual([...APPROVED_BENCHMARKS].sort(byId));
    // Sato 2023 doesn't state sex, so its rows are kept but never scored.
    expect(rows.results.filter((r) => r.sex === null).map((r) => String(r.id).split("-")[0])).toEqual(["sato2023", "sato2023"]);

    const body = (await (await createTestClient().request("/api/catalog/sports/rugby_union/tests")).json()) as SportTestsDto;
    const wing = body.benchmarks.find((b) => b.id === "smart2013-030")!;
    expect(wing).toMatchObject({ positionId: "rugby_union.back_three", sex: "male", valueCanonical: 2.89, statistic: "mean" });
    expect(wing.sampleDescription).toMatch(/Outside backs, n = 172/);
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
    const { cookie, body, email } = await registerUser(client);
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

    const res = await deleteAccount(client, cookie, email);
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
