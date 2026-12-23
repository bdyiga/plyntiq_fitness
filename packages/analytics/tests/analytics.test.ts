import type { AssessmentResultDto, ConditioningSessionDto, WorkoutDto } from "@plyntiq/shared";
import { describe, expect, it } from "vitest";
import {
  assessmentSeries,
  comparePeriods,
  compareTrainingAndPerformance,
  dayTime,
  describeChange,
  estimateOneRepMax,
  evaluateDataQuality,
  percentChange,
  strengthSeries,
  weekStart,
  weeklyConditioningLoad,
  weeklyVolume,
  type Point,
} from "../src";

const set = (exerciseId: string, reps: number, loadKg: number) => ({
  id: `${exerciseId}-${reps}-${loadKg}`, exerciseId, exerciseName: exerciseId, setIndex: 0, reps, loadValue: loadKg, loadUnit: "kg" as const, loadKg, rpe: null,
});
const workout = (id: string, date: string, sets: ReturnType<typeof set>[]): WorkoutDto => ({ id, workoutDate: date, notes: null, sets, createdAt: "", updatedAt: "" });
const sprint = (id: string, date: string, s: number, method: AssessmentResultDto["method"] = "timing_gates"): AssessmentResultDto => ({
  id, definitionId: "sprint_20m", assessedOn: date, value: s, unit: "s", valueCanonical: s, method, surface: null, footwear: null, conditionsNote: null, notes: null, camera: null, createdAt: "", updatedAt: "",
});
const pt = (date: string, value: number, method?: string): Point => ({ date, t: dayTime(date), value, ref: { kind: "assessment", id: date }, detail: "", ...(method ? { method } : {}) });

const SQUAT = { label: "estimated squat 1RM", unit: "kg", better: "higher" as const, decimals: 1 };
const SPRINT = { label: "20 m sprint time", unit: "s", better: "lower" as const, decimals: 2 };

describe("estimateOneRepMax (Epley)", () => {
  it("matches weight × (1 + reps / 30)", () => {
    expect(estimateOneRepMax(100, 5)).toBeCloseTo(116.667, 3);
    expect(estimateOneRepMax(140, 1)).toBe(140);
  });
  it("skips sets it would misjudge", () => {
    expect(estimateOneRepMax(60, 12)).toBeNull();
    expect(estimateOneRepMax(0, 5)).toBeNull();
    expect(estimateOneRepMax(100, 0)).toBeNull();
  });
});

describe("series", () => {
  const workouts = [
    workout("w2", "2026-11-10", [set("back_squat", 5, 105), set("back_squat", 3, 110), set("bench_press", 5, 80)]),
    workout("w1", "2026-11-03", [set("back_squat", 5, 100), set("back_squat", 12, 80)]),
    workout("w3", "2026-11-11", [set("bench_press", 5, 80)]),
  ];
  const squat = (id: string) => id === "back_squat";

  it("takes the best valid e1RM per workout, oldest first, and skips workouts without the lift", () => {
    const s = strengthSeries(workouts, squat);
    expect(s.map((p) => p.date)).toEqual(["2026-11-03", "2026-11-10"]);
    expect(s[0]!.value).toBeCloseTo(116.667, 2);
    expect(s[1]!.value).toBeCloseTo(122.5, 2); // 105 × (1 + 5/30) beats 110 × 1.1 = 121
    expect(s[1]!.ref).toEqual({ kind: "workout", id: "w2" });
  });

  it("sums weekly volume for the chosen exercises by Monday-start week", () => {
    expect(weekStart("2026-11-11")).toBe("2026-11-09");
    const v = weeklyVolume(workouts, squat);
    expect(v.map((p) => [p.date, p.value])).toEqual([
      ["2026-11-02", 5 * 100 + 12 * 80],
      ["2026-11-09", 5 * 105 + 3 * 110],
    ]);
  });

  it("computes weekly session-RPE load as minutes × RPE", () => {
    const c = (id: string, date: string, min: number, rpe: number): ConditioningSessionDto => ({
      id, sessionDate: date, type: "run", durationS: min * 60, distanceValue: null, distanceUnit: null, distanceM: null, sessionRpe: rpe, notes: null, createdAt: "", updatedAt: "",
    });
    const l = weeklyConditioningLoad([c("a", "2026-11-03", 30, 6), c("b", "2026-11-05", 20, 8)]);
    expect(l).toEqual([expect.objectContaining({ date: "2026-11-02", value: 30 * 6 + 20 * 8 })]);
  });

  it("reads assessments in canonical units for one test only", () => {
    const a = assessmentSeries([sprint("b", "2026-11-20", 3.1), sprint("a", "2026-11-01", 3.2)], "sprint_20m");
    expect(a.map((p) => p.value)).toEqual([3.2, 3.1]);
    expect(assessmentSeries([sprint("a", "2026-11-01", 3.2)], "vertical_jump")).toEqual([]);
  });
});

describe("changes", () => {
  it("reproduces the spec example: squat +12%, sprint about 3.1% faster", () => {
    expect(percentChange(100, 112)).toBeCloseTo(12, 6);
    const s = describeChange(pt("2026-10-01", 3.2), pt("2026-11-26", 3.1), "lower");
    expect(s.percent).toBeCloseTo(-3.125, 3);
    expect(s.direction).toBe("better");
  });

  it("treats a lower sprint time as better and a lower squat as worse", () => {
    expect(describeChange(pt("2026-10-01", 100), pt("2026-11-01", 95), "higher").direction).toBe("worse");
    expect(describeChange(pt("2026-10-01", 3.2), pt("2026-11-01", 3.4), "lower").direction).toBe("worse");
    expect(describeChange(pt("2026-10-01", 100), pt("2026-11-01", 100.2), "higher").direction).toBe("same");
  });
});

describe("evaluateDataQuality", () => {
  it("flags too few tests, mixed methods, hand timing, short spans and gaps", () => {
    const codes = (p: Point[], t: Point[]) => evaluateDataQuality(p, t).map((f) => f.code);
    expect(codes([], [])).toEqual(["no_data"]);
    expect(codes([pt("2026-10-01", 3.2, "timing_gates"), pt("2026-10-08", 3.1, "timing_gates")], [pt("2026-10-01", 1), pt("2026-10-08", 2)])).toEqual(["too_few_tests", "short_period"]);
    expect(codes([pt("2026-09-01", 3.2, "hand_timed"), pt("2026-10-01", 3.1, "timing_gates"), pt("2026-12-01", 3.0, "timing_gates")], [pt("2026-09-01", 1), pt("2026-12-01", 2)])).toEqual(["mixed_methods", "hand_timing", "large_gap"]);
    expect(codes([pt("2026-10-01", 3.2, "timing_gates"), pt("2026-10-22", 3.15, "timing_gates"), pt("2026-11-12", 3.1, "timing_gates")], [pt("2026-10-01", 1), pt("2026-11-12", 2)])).toEqual([]);
  });
});

describe("compareTrainingAndPerformance", () => {
  const training = [pt("2026-10-01", 100), pt("2026-10-29", 106), pt("2026-11-26", 112)];
  const perf = [pt("2026-10-01", 3.2, "timing_gates"), pt("2026-10-29", 3.16, "timing_gates"), pt("2026-11-26", 3.1, "timing_gates")];

  it("describes both changes and never claims causation", () => {
    const r = compareTrainingAndPerformance(training, perf, SQUAT, SPRINT);
    expect(r.relationship).toBe("moved_together");
    expect(r.training!.percent).toBeCloseTo(12, 6);
    expect(r.summary).toContain("estimated squat 1RM rose 12%");
    expect(r.summary).toContain("20 m sprint time dropped 3.1%");
    expect(r.summary).not.toMatch(/because|caused|led to|thanks to/i);
    expect(r.limitations[0]).toMatch(/doesn't show that one caused the other/);
    expect(r.flags).toEqual([]);
  });

  it("refuses to compare with fewer than 3 tests and says what to log next", () => {
    const r = compareTrainingAndPerformance(training, perf.slice(0, 2), SQUAT, SPRINT);
    expect(r.relationship).toBe("not_enough_data");
    expect(r.summary).toMatch(/Not enough data/);
    expect(r.nextStep).toMatch(/Log another 20 m sprint time test/);
  });

  it("reports when training improved but performance did not", () => {
    const worse = [pt("2026-10-01", 3.1, "timing_gates"), pt("2026-10-29", 3.15, "timing_gates"), pt("2026-11-26", 3.2, "timing_gates")];
    expect(compareTrainingAndPerformance(training, worse, SQUAT, SPRINT).relationship).toBe("training_only");
  });
});

describe("comparePeriods", () => {
  it("averages each side of the split and counts training in between", () => {
    const perf = [pt("2026-10-01", 3.3), pt("2026-10-08", 3.25), pt("2026-11-20", 3.1), pt("2026-11-27", 3.12)];
    const sessions = [pt("2026-10-05", 1), pt("2026-10-15", 1), pt("2026-11-01", 1), pt("2026-11-25", 1)];
    const r = comparePeriods(perf, sessions, dayTime("2026-11-01"), "lower");
    expect(r.baseline).toMatchObject({ count: 2, from: "2026-10-01", to: "2026-10-08" });
    expect(r.baseline.mean).toBeCloseTo(3.275, 6);
    expect(r.current.mean).toBeCloseTo(3.11, 6);
    expect(r.direction).toBe("better");
    expect(r.trainingBetween).toBe(2);
  });

  it("leaves a missing period missing", () => {
    const r = comparePeriods([pt("2026-10-01", 3.3)], [], dayTime("2026-11-01"), "lower");
    expect(r.current.mean).toBeNull();
    expect(r.percent).toBeNull();
    expect(r.flags.map((f) => f.code)).toContain("too_few_tests");
  });
});
