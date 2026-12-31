import { describe, expect, it } from "vitest";
import { createTestClient, registerUser, send, VALID_PROFILE } from "./helpers";

const TRAINING_PROFILE = { ...VALID_PROFILE, primarySportId: "training", primaryGoalId: "max_strength" };

describe('"No sport, just training"', () => {
  it("saves a profile with no sport, and no team, level or benchmark answers", async () => {
    const client = createTestClient();
    const { cookie } = await registerUser(client);
    const res = await send(client, cookie, "PUT", "/api/me/profile", { ...TRAINING_PROFILE, athleteStatus: "tryouts", competitionLevel: "club", benchmarkSex: "male" });
    expect(res.status).toBe(200);
    const { profile } = (await res.json()) as { profile: Record<string, unknown> };
    expect(profile).toMatchObject({ primarySportId: "training", positionId: null, athleteStatus: null, competitionLevel: null, benchmarkSex: null });
  });

  it("clears a rugby athlete's position and team answers when they switch to no sport", async () => {
    const client = createTestClient();
    const { cookie } = await registerUser(client);
    const rugby = { ...VALID_PROFILE, positionId: "rugby_union.centre", athleteStatus: "on_team", competitionLevel: "varsity", benchmarkSex: "female" };
    expect((await send(client, cookie, "PUT", "/api/me/profile", rugby)).status).toBe(200);
    // The form sends no position for a sport without positions.
    const res = await send(client, cookie, "PUT", "/api/me/profile", TRAINING_PROFILE);
    const { profile } = (await res.json()) as { profile: Record<string, unknown> };
    expect(profile).toMatchObject({ primarySportId: "training", positionId: null, athleteStatus: null, competitionLevel: null, benchmarkSex: null });
    // And back again: nothing about the rugby profile is lost from the schema's side.
    const back = await send(client, cookie, "PUT", "/api/me/profile", rugby);
    expect(((await back.json()) as { profile: Record<string, unknown> }).profile).toMatchObject({ positionId: "rugby_union.centre", benchmarkSex: "female" });
  });

  it("refuses a rugby position with no sport", async () => {
    const client = createTestClient();
    const { cookie } = await registerUser(client);
    expect((await send(client, cookie, "PUT", "/api/me/profile", { ...TRAINING_PROFILE, positionId: "rugby_union.prop" })).status).toBe(400);
  });

  it("has sprint and jump tests, but no positions or benchmarks", async () => {
    const res = await createTestClient().request("/api/catalog/sports/training/tests");
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ sportId: "training", assessments: ["sprint_20m", "vertical_jump"], positions: [], benchmarks: [] });
  });

  it("logs workouts, conditioning and tests like any athlete", async () => {
    const client = createTestClient();
    const { cookie } = await registerUser(client);
    expect((await send(client, cookie, "PUT", "/api/me/profile", TRAINING_PROFILE)).status).toBe(200);
    for (const [path, body] of [
      ["/api/workouts", { workoutDate: "2026-10-20", sets: [{ exerciseId: "back_squat", reps: 5, loadValue: 100, loadUnit: "kg" }] }],
      ["/api/conditioning", { sessionDate: "2026-10-20", type: "run", durationS: 600, sessionRpe: 5 }],
      ["/api/assessments", { definitionId: "vertical_jump", assessedOn: "2026-10-20", value: 50, unit: "cm", method: "jump_mat" }],
    ] as const) {
      expect((await send(client, cookie, "POST", path, body)).status, path).toBe(201);
    }
  });
});
