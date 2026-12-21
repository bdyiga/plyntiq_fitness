import { describe, expect, it } from "vitest";
import { SPORT_ASSESSMENTS, SPORT_POSITIONS, SPORTS } from "./catalog";
import { createShareLinkSchema, registerFormSchema, shareTokenSchema, upsertProfileSchema } from "./schemas";

const validProfile = {
  primarySportId: "rugby_union",
  primaryGoalId: "acceleration",
  preferredWeightUnit: "kg",
  preferredDistanceUnit: "m",
};

describe("upsertProfileSchema", () => {
  it("accepts a valid profile", () => {
    expect(upsertProfileSchema.safeParse(validProfile).success).toBe(true);
  });

  it("rejects unknown keys such as userId (ownership smuggling)", () => {
    const result = upsertProfileSchema.safeParse({ ...validProfile, userId: "someone-else" });
    expect(result.success).toBe(false);
  });

  it("accepts a position from the athlete's sport and defaults the optional fields to null", () => {
    const parsed = upsertProfileSchema.parse({ ...validProfile, positionId: "rugby_union.prop" });
    expect(parsed).toMatchObject({ positionId: "rugby_union.prop", athleteStatus: null, competitionLevel: null });
  });

  it("rejects a position from another sport", () => {
    expect(upsertProfileSchema.safeParse({ ...validProfile, positionId: "rugby_sevens.back" }).success).toBe(false);
  });

  it("rejects sports and goals outside the catalog", () => {
    expect(upsertProfileSchema.safeParse({ ...validProfile, primarySportId: "curling" }).success).toBe(false);
    expect(upsertProfileSchema.safeParse({ ...validProfile, primaryGoalId: "fly" }).success).toBe(false);
  });
});

describe("registerFormSchema", () => {
  const valid = {
    name: "Test Athlete",
    email: "athlete@example.com",
    password: "a-long-enough-password",
    adultConfirmed: true,
    privacyAccepted: true,
  };

  it("accepts a valid registration", () => {
    expect(registerFormSchema.safeParse(valid).success).toBe(true);
  });

  it("requires adult confirmation and privacy acceptance", () => {
    expect(registerFormSchema.safeParse({ ...valid, adultConfirmed: false }).success).toBe(false);
    expect(registerFormSchema.safeParse({ ...valid, privacyAccepted: false }).success).toBe(false);
  });

  it("enforces minimum password length", () => {
    expect(registerFormSchema.safeParse({ ...valid, password: "short" }).success).toBe(false);
  });
});

describe("sport catalog", () => {
  it("gives every sport a test set and keeps position IDs unique and prefixed by their sport", () => {
    for (const sport of SPORTS) expect(SPORT_ASSESSMENTS[sport.id].length).toBeGreaterThan(0);
    const ids = SPORT_POSITIONS.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const p of SPORT_POSITIONS) expect(p.id.startsWith(`${p.sportId}.`)).toBe(true);
  });
});

describe("createShareLinkSchema", () => {
  const valid = { label: "  Coach   Ruiz ", scopes: ["workouts", "assessments"], expiresInDays: 30 };

  it("normalizes the label and sorts scopes", () => {
    expect(createShareLinkSchema.parse(valid)).toEqual({
      label: "Coach Ruiz",
      scopes: ["assessments", "workouts"],
      expiresInDays: 30,
    });
  });

  it("requires a known, non-empty, duplicate-free scope list and an allowed duration", () => {
    expect(createShareLinkSchema.safeParse({ ...valid, scopes: [] }).success).toBe(false);
    expect(createShareLinkSchema.safeParse({ ...valid, scopes: ["notes"] }).success).toBe(false);
    expect(createShareLinkSchema.safeParse({ ...valid, scopes: ["workouts", "workouts"] }).success).toBe(false);
    expect(createShareLinkSchema.safeParse({ ...valid, expiresInDays: 7 }).success).toBe(false);
  });
});

describe("shareTokenSchema", () => {
  it("accepts only 43-character base64url tokens", () => {
    expect(shareTokenSchema.safeParse("a".repeat(43)).success).toBe(true);
    expect(shareTokenSchema.safeParse("a".repeat(42)).success).toBe(false);
    expect(shareTokenSchema.safeParse(`${"a".repeat(42)}/`).success).toBe(false);
  });
});
