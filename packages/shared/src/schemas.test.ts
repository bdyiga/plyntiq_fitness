import { describe, expect, it } from "vitest";
import { SPORT_ASSESSMENTS, SPORT_POSITIONS, SPORTS } from "./catalog";
import { consentSchema, createShareLinkSchema, PRIVACY_POLICY_VERSION, registerFormSchema, shareTokenSchema, signInCodeSchema, upsertProfileSchema } from "./schemas";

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

  it("takes \"No sport, just training\" and clears the team, level and benchmark answers", () => {
    const parsed = upsertProfileSchema.parse({
      ...validProfile,
      primarySportId: "training",
      athleteStatus: "tryouts",
      competitionLevel: "club",
      benchmarkSex: "male",
    });
    expect(parsed).toMatchObject({ primarySportId: "training", positionId: null, athleteStatus: null, competitionLevel: null, benchmarkSex: null });
    expect(upsertProfileSchema.safeParse({ ...validProfile, primarySportId: "training", positionId: "rugby_union.prop" }).success).toBe(false);
  });

  it("keeps a rugby athlete's answers as they are", () => {
    const parsed = upsertProfileSchema.parse({ ...validProfile, athleteStatus: "tryouts", competitionLevel: "club", benchmarkSex: "female" });
    expect(parsed).toMatchObject({ athleteStatus: "tryouts", competitionLevel: "club", benchmarkSex: "female" });
  });

  it("rejects sports and goals outside the catalog", () => {
    expect(upsertProfileSchema.safeParse({ ...validProfile, primarySportId: "curling" }).success).toBe(false);
    expect(upsertProfileSchema.safeParse({ ...validProfile, primaryGoalId: "fly" }).success).toBe(false);
  });
});

describe("registerFormSchema", () => {
  it("needs only a name and an email", () => {
    expect(registerFormSchema.safeParse({ name: "Test Athlete", email: "athlete@example.com" }).success).toBe(true);
    expect(registerFormSchema.safeParse({ name: "", email: "athlete@example.com" }).success).toBe(false);
    expect(registerFormSchema.safeParse({ name: "A", email: "not-an-email" }).success).toBe(false);
  });

  it("no longer accepts a password", () => {
    expect(registerFormSchema.safeParse({ name: "A", email: "a@example.com", password: "a-long-enough-password" }).success).toBe(false);
  });
});

describe("signInCodeSchema", () => {
  it("takes the six digits however they were pasted", () => {
    expect(signInCodeSchema.parse("012345")).toBe("012345");
    expect(signInCodeSchema.parse(" 012 345 ")).toBe("012345");
    expect(signInCodeSchema.parse("012-345")).toBe("012345");
  });

  it("refuses anything else", () => {
    for (const bad of ["", "12345", "1234567", "12345a"]) expect(signInCodeSchema.safeParse(bad).success, bad).toBe(false);
  });
});

describe("consentSchema", () => {
  it("requires adult confirmation and the current privacy notice", () => {
    expect(consentSchema.safeParse({ adultConfirmed: true, privacyPolicyVersion: PRIVACY_POLICY_VERSION }).success).toBe(true);
    expect(consentSchema.safeParse({ adultConfirmed: false, privacyPolicyVersion: PRIVACY_POLICY_VERSION }).success).toBe(false);
    expect(consentSchema.safeParse({ adultConfirmed: true, privacyPolicyVersion: "2000-01-01" }).success).toBe(false);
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
