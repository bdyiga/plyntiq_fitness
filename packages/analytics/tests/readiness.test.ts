import { describe, expect, it } from "vitest";
import {
  computeReadiness,
  currentLevel,
  matchBenchmark,
  readinessHistory,
  testScore,
  type ReadinessBenchmark,
  type ReadinessInput,
  type ReadinessResult,
} from "../src";

// Sample benchmarks for tests only. Not real data: the real ones come from
// reviewed studies loaded into position_benchmarks.
const bm = (over: Partial<ReadinessBenchmark>): ReadinessBenchmark => ({
  id: "b",
  definitionId: "sprint_20m",
  positionId: null,
  positionGroup: null,
  competitionLevel: null,
  sex: "male",
  statistic: "mean",
  valueCanonical: 3.0,
  sourceTitle: "Sample benchmark (test data)",
  sourceUrl: "https://example.org/sample",
  sourceDoi: null,
  ...over,
});

const res = (definitionId: string, assessedOn: string, valueCanonical: number, method = "timing_gates"): ReadinessResult => ({
  definitionId,
  assessedOn,
  valueCanonical,
  method,
});

const TESTS = [
  { id: "sprint_20m", name: "20 m sprint", better: "lower" as const, unit: "s" },
  { id: "vertical_jump", name: "vertical jump", better: "higher" as const, unit: "cm" },
];

const athlete = { positionId: "rugby_union.back_three", positionGroup: "back", competitionLevel: "club", sex: "male" };

const input = (over: Partial<ReadinessInput>): ReadinessInput => ({
  tests: TESTS,
  results: [],
  benchmarks: [],
  ...athlete,
  today: "2026-12-22",
  ...over,
});

const threeSprints = [res("sprint_20m", "2026-11-01", 3.4), res("sprint_20m", "2026-11-15", 3.3), res("sprint_20m", "2026-12-01", 3.2)];
const threeJumps = [res("vertical_jump", "2026-11-01", 50, "jump_mat"), res("vertical_jump", "2026-11-15", 52, "jump_mat"), res("vertical_jump", "2026-12-01", 54, "jump_mat")];

describe("testScore", () => {
  it("uses target ÷ yours for times and yours ÷ target for heights", () => {
    expect(testScore(3.3, 3.0, "lower")).toBeCloseTo(90.909, 2);
    expect(testScore(45, 50, "higher")).toBeCloseTo(90, 5);
  });
  it("caps at 100 once the target is met", () => {
    expect(testScore(2.9, 3.0, "lower")).toBe(100);
    expect(testScore(60, 50, "higher")).toBe(100);
  });
});

describe("matchBenchmark", () => {
  const rows = [
    bm({ id: "sport", valueCanonical: 3.1 }),
    bm({ id: "group", positionGroup: "back", valueCanonical: 3.05 }),
    bm({ id: "group-club", positionGroup: "back", competitionLevel: "club", valueCanonical: 3.02 }),
    bm({ id: "pos", positionId: "rugby_union.back_three", valueCanonical: 2.98 }),
    bm({ id: "pos-varsity", positionId: "rugby_union.back_three", competitionLevel: "varsity", valueCanonical: 2.9 }),
    bm({ id: "other-pos", positionId: "rugby_union.prop", valueCanonical: 3.4 }),
  ];

  it("prefers own position, then own level", () => {
    expect(matchBenchmark(rows, "sprint_20m", athlete)?.benchmark.id).toBe("pos");
    expect(matchBenchmark(rows, "sprint_20m", { ...athlete, competitionLevel: "varsity" })?.benchmark.id).toBe("pos-varsity");
  });

  it("never uses another position", () => {
    const m = matchBenchmark(rows.filter((r) => !r.id.startsWith("pos")), "sprint_20m", athlete);
    expect(m?.benchmark.id).toBe("group-club");
    expect(m?.scope).toBe("group");
    expect(matchBenchmark([rows[5]!], "sprint_20m", athlete)).toBeNull();
  });

  it("falls back to players at another level, after any-level rows, and says so", () => {
    expect(matchBenchmark([bm({ id: "other", competitionLevel: "other" }), bm({ id: "any" })], "sprint_20m", athlete)?.benchmark.id).toBe("any");
    const m = matchBenchmark([bm({ id: "other", positionGroup: "back", competitionLevel: "other" }), bm({ id: "sport-club", competitionLevel: "club" })], "sprint_20m", athlete);
    // Position fit comes before level fit.
    expect(m?.benchmark.id).toBe("other");
    expect(m?.level).toBe("other");
  });

  it("uses men's or women's benchmarks only for an athlete who chose them", () => {
    const women = bm({ id: "w", sex: "female" });
    expect(matchBenchmark([women], "sprint_20m", athlete)).toBeNull();
    expect(matchBenchmark([women], "sprint_20m", { ...athlete, sex: "female" })?.benchmark.id).toBe("w");
    expect(matchBenchmark([bm({})], "sprint_20m", { ...athlete, sex: null })).toBeNull();
    // A study that doesn't state sex is never scored.
    expect(matchBenchmark([bm({ sex: null })], "sprint_20m", athlete)).toBeNull();
  });

  it("falls back to the whole sport when the athlete has no position", () => {
    const m = matchBenchmark(rows, "sprint_20m", { positionId: null, positionGroup: null, competitionLevel: null, sex: "male" });
    expect(m?.benchmark.id).toBe("sport");
    expect(m?.scope).toBe("sport");
  });

  it("picks the median over the mean over high percentiles", () => {
    const m = matchBenchmark(
      [bm({ id: "p90", statistic: "p90" }), bm({ id: "mean", statistic: "mean" }), bm({ id: "median", statistic: "median" })],
      "sprint_20m",
      athlete,
    );
    expect(m?.benchmark.id).toBe("median");
  });
});

describe("currentLevel", () => {
  it("needs 3 results with one method, and takes the median of the latest 3", () => {
    const lvl = currentLevel([res("sprint_20m", "2026-10-01", 3.6), ...threeSprints.slice(0, 2), res("sprint_20m", "2026-12-01", 3.5)]);
    expect(lvl.value).toBe(3.4);
    expect(lvl.from).toBe("2026-11-01");
    expect(lvl.count).toBe(4);
  });

  it("doesn't mix methods", () => {
    const lvl = currentLevel([...threeSprints.slice(0, 2), res("sprint_20m", "2026-12-10", 3.1, "hand_timed")]);
    expect(lvl.value).toBeNull();
    expect(lvl.method).toBe("timing_gates");
    expect(lvl.count).toBe(2);
  });

  it("uses the most recent method that has enough results", () => {
    const hand = [res("sprint_20m", "2026-12-02", 3.1, "hand_timed"), res("sprint_20m", "2026-12-09", 3.05, "hand_timed"), res("sprint_20m", "2026-12-16", 3.0, "hand_timed")];
    expect(currentLevel([...threeSprints, ...hand]).method).toBe("hand_timed");
  });
});

describe("computeReadiness", () => {
  it("says so when no benchmark exists, and gives no score", () => {
    const r = computeReadiness(input({ results: [...threeSprints, ...threeJumps] }));
    expect(r.status).toBe("no_benchmarks");
    expect(r.score).toBeNull();
    expect(r.tests.every((t) => t.status === "no_benchmark")).toBe(true);
    expect(r.summary).toMatch(/no reviewed benchmarks for your position/);
  });

  it("asks the athlete to choose men's or women's benchmarks first", () => {
    const r = computeReadiness(input({ sex: null, results: threeSprints, benchmarks: [bm({})] }));
    expect(r.status).toBe("choose_benchmarks");
    expect(r.score).toBeNull();
    expect(r.nextStep).toBe("Choose men's or women's benchmarks in your profile.");
  });

  it("waits for 3 same-method tests before scoring", () => {
    const r = computeReadiness(input({
      results: [...threeSprints, ...threeJumps.slice(0, 1)],
      benchmarks: [bm({ id: "s" }), bm({ id: "j", definitionId: "vertical_jump", valueCanonical: 60 })],
    }));
    expect(r.status).toBe("needs_tests");
    expect(r.score).toBeNull();
    expect(r.tests[1]!.testsNeeded).toBe(2);
    expect(r.nextStep).toBe("Log 2 more vertical jump tests measured by jump mat.");
  });

  it("averages the test scores once every benchmarked test is scored", () => {
    const r = computeReadiness(input({
      results: [...threeSprints, ...threeJumps],
      benchmarks: [bm({ id: "s", valueCanonical: 3.0 }), bm({ id: "j", definitionId: "vertical_jump", valueCanonical: 60 })],
    }));
    expect(r.status).toBe("ready");
    // Sprint median 3.3 vs 3.0 → 90.9; jump median 52 vs 60 → 86.7.
    expect(r.tests[0]!.score).toBeCloseTo(90.909, 2);
    expect(r.tests[1]!.score).toBeCloseTo(86.667, 2);
    expect(r.score).toBeCloseTo(88.788, 2);
    expect(r.tests[1]!.gap).toBe(8);
    expect(r.summary).toBe("Your biggest gap is the vertical jump: 8 cm from the benchmark.");
  });

  it("scores only the tests that have a benchmark", () => {
    const r = computeReadiness(input({ results: threeSprints, benchmarks: [bm({ valueCanonical: 3.3 })] }));
    expect(r.status).toBe("ready");
    expect(r.score).toBe(100);
    expect(r.benchmarkedCount).toBe(1);
    expect(r.tests[1]!.status).toBe("no_benchmark");
    expect(r.summary).toBe("You meet the benchmark on your test.");
  });

  it("flags hand timing, old tests and broader benchmarks", () => {
    const hand = threeSprints.map((x) => ({ ...x, method: "hand_timed", assessedOn: x.assessedOn.replace("2026", "2025") }));
    const r = computeReadiness(input({ results: hand, benchmarks: [bm({})] }));
    const codes = r.tests[0]!.flags.map((f) => f.code);
    expect(codes).toContain("hand_timing");
    expect(codes).toContain("old_tests");
    expect(codes).toContain("broad_benchmark");
  });
});

describe("readinessHistory", () => {
  const benchmarks = [bm({}), bm({ id: "j", definitionId: "vertical_jump", valueCanonical: 60 })];

  it("starts only when every benchmarked test has three results, and ends at today's score", () => {
    const results = [...threeSprints, ...threeJumps, res("sprint_20m", "2026-12-20", 3.1)];
    const h = readinessHistory(input({ benchmarks, results }));
    expect(h.map((p) => p.date)).toEqual(["2026-12-01", "2026-12-20"]);
    // Dec 1: sprint middle 3.3 against 3.0, jump middle 52 against 60.
    expect(h[0]!.score).toBeCloseTo((90.909 + 86.667) / 2, 2);
    expect(h[1]!.score).toBe(computeReadiness(input({ benchmarks, results })).score);
  });

  it("never lets a later test change an earlier score", () => {
    const early = readinessHistory(input({ benchmarks, results: [...threeSprints, ...threeJumps] }));
    const late = readinessHistory(input({ benchmarks, results: [res("sprint_20m", "2026-12-20", 2.5), ...threeJumps, ...threeSprints] }));
    expect(late[0]).toEqual(early[0]);
  });

  it("skips a day whose test didn't count, and records which method did", () => {
    const hand = ["2026-12-05", "2026-12-08", "2026-12-11"].map((d) => res("sprint_20m", d, 3.0, "hand_timed"));
    const h = readinessHistory(input({ benchmarks, results: [...threeSprints, ...threeJumps, ...hand] }));
    // Two hand times aren't enough to use; the third is, and the method changes with it.
    expect(h.map((p) => p.date)).toEqual(["2026-12-01", "2026-12-11"]);
    expect(h.map((p) => p.tests[0]!.method)).toEqual(["timing_gates", "hand_timed"]);
  });

  it("is empty with too few tests or no benchmark", () => {
    expect(readinessHistory(input({ benchmarks, results: threeSprints }))).toEqual([]);
    expect(readinessHistory(input({ results: [...threeSprints, ...threeJumps] }))).toEqual([]);
  });
});
