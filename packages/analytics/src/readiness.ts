import { DAY_MS, dayTime, round } from "./series";
import { MIN_TESTS, type Better } from "./translation";

/**
 * Selection readiness: how close an athlete's recent tests are to what their
 * position needs, as one number ("78% ready").
 *
 * The targets are rows in `position_benchmarks` (published, reviewed values),
 * never numbers made up in code. With no benchmark for a test, that test has
 * no score and the screen says so. Every number here is calculated, not AI.
 */

/** One reviewed benchmark row, in the test's canonical unit (s, cm). */
export interface ReadinessBenchmark {
  id: string;
  definitionId: string;
  positionId: string | null;
  positionGroup: string | null;
  competitionLevel: string | null;
  /** male | female; null when the study doesn't say. */
  sex: string | null;
  statistic: string;
  valueCanonical: number;
  sourceTitle: string;
  sourceUrl: string | null;
  sourceDoi: string | null;
  sampleDescription?: string | null;
}

export interface ReadinessTestDef {
  id: string;
  name: string;
  better: Better;
  /** Canonical unit, for messages ("s", "cm"). */
  unit: string;
}

export interface ReadinessResult {
  definitionId: string;
  assessedOn: string;
  valueCanonical: number;
  method: string;
}

export interface ReadinessInput {
  /** The sport's test set, in display order. */
  tests: readonly ReadinessTestDef[];
  results: readonly ReadinessResult[];
  benchmarks: readonly ReadinessBenchmark[];
  positionId: string | null;
  positionGroup: string | null;
  competitionLevel: string | null;
  /** Which benchmarks to compare with (male | female); null until the athlete chooses. */
  sex: string | null;
  /** YYYY-MM-DD; tests older than STALE_DAYS before this are flagged. */
  today: string;
}

/** How closely a benchmark fits the athlete. */
export type BenchmarkScope = "position" | "group" | "sport";

/** same: the athlete's own level; any: the benchmark covers every level; other: players at a different level. */
export type LevelFit = "same" | "any" | "other";

export interface BenchmarkMatch {
  benchmark: ReadinessBenchmark;
  scope: BenchmarkScope;
  level: LevelFit;
}

export type TestStatus = "scored" | "needs_tests" | "no_benchmark";

export interface ReadinessFlag {
  code: "hand_timing" | "old_tests" | "broad_benchmark";
  message: string;
}

export interface TestReadiness {
  test: ReadinessTestDef;
  status: TestStatus;
  match: BenchmarkMatch | null;
  /** The method the current value is based on (most recent method with enough tests). */
  method: string | null;
  /** Same-method tests available, and how many more are needed. */
  sameMethodCount: number;
  testsNeeded: number;
  /** Median of the latest MIN_TESTS same-method results. */
  current: number | null;
  currentFrom: string | null;
  currentTo: string | null;
  target: number | null;
  /** 0–100, capped at 100 once the target is met. */
  score: number | null;
  /** How far from the target, in the test's unit; 0 once met. */
  gap: number | null;
  met: boolean;
  flags: ReadinessFlag[];
}

export type ReadinessStatus = "ready" | "needs_tests" | "no_benchmarks" | "choose_benchmarks";

export interface ReadinessReport {
  status: ReadinessStatus;
  /** 0–100; null until every test that has a benchmark has a score. */
  score: number | null;
  tests: TestReadiness[];
  /** Tests that count toward the score (have a benchmark). */
  benchmarkedCount: number;
  scoredCount: number;
  flags: ReadinessFlag[];
  summary: string;
  nextStep: string;
}

/** Tests older than this many days may not reflect current ability. */
export const STALE_DAYS = 90;

/**
 * Which summary statistic stands for "what the position needs" when a study
 * reports several. The typical player at that level (median, then mean) comes
 * first; higher percentiles are used only when nothing else is given.
 */
export const STATISTIC_PREFERENCE = ["median", "p50", "mean", "p75", "p90"] as const;

const statRank = (s: string) => {
  const i = (STATISTIC_PREFERENCE as readonly string[]).indexOf(s.toLowerCase());
  return i === -1 ? STATISTIC_PREFERENCE.length : i;
};

export interface AthleteFit {
  positionId: string | null;
  positionGroup: string | null;
  competitionLevel: string | null;
  sex: string | null;
}

/**
 * The best-fitting benchmark for one test. Position always comes first: own
 * position beats position group, which beats the whole sport, and another
 * position's or group's numbers never apply. Within that, the athlete's own
 * level beats "any level", which beats players at another level (most
 * published data is from professional or international players, so a club
 * athlete may only have those). Men's and women's benchmarks are used only for
 * an athlete who chose them; rows whose sex the study didn't state are never used.
 */
export function matchBenchmark(
  benchmarks: readonly ReadinessBenchmark[],
  definitionId: string,
  athlete: AthleteFit,
): BenchmarkMatch | null {
  let best: { m: BenchmarkMatch; rank: number; stat: number } | null = null;
  for (const b of benchmarks) {
    if (b.definitionId !== definitionId || !(b.valueCanonical > 0)) continue;
    if (b.sex === null || b.sex !== athlete.sex) continue;
    let scope: BenchmarkScope;
    if (b.positionId !== null) {
      if (!athlete.positionId || b.positionId !== athlete.positionId) continue;
      scope = "position";
    } else if (b.positionGroup !== null) {
      if (!athlete.positionGroup || b.positionGroup !== athlete.positionGroup) continue;
      scope = "group";
    } else {
      scope = "sport";
    }
    const level: LevelFit =
      b.competitionLevel === null ? "any" : b.competitionLevel === athlete.competitionLevel ? "same" : "other";
    const rank = (scope === "position" ? 2 : scope === "group" ? 1 : 0) * 3 + (level === "same" ? 2 : level === "any" ? 1 : 0);
    const stat = statRank(b.statistic);
    if (!best || rank > best.rank || (rank === best.rank && (stat < best.stat || (stat === best.stat && b.id < best.m.benchmark.id)))) {
      best = { m: { benchmark: b, scope, level }, rank, stat };
    }
  }
  return best?.m ?? null;
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
};

const byDate = <T extends { assessedOn: string }>(a: readonly T[]) => [...a].sort((x, y) => x.assessedOn.localeCompare(y.assessedOn));

/**
 * The athlete's current level on one test. Results measured different ways
 * aren't comparable, so it uses one method: the most recent method that has at
 * least MIN_TESTS results, else the method closest to having enough.
 */
export function currentLevel(results: readonly ReadinessResult[]) {
  const sorted = byDate(results);
  const byMethod = new Map<string, ReadinessResult[]>();
  for (const r of sorted) byMethod.set(r.method, [...(byMethod.get(r.method) ?? []), r]);
  let method: string | null = null;
  for (let i = sorted.length - 1; i >= 0; i--) {
    const m = sorted[i]!.method;
    if (byMethod.get(m)!.length >= MIN_TESTS) {
      method = m;
      break;
    }
  }
  if (method === null) {
    // Not enough of any one method: point at the one with the most results (latest wins a tie).
    let most = 0;
    for (let i = sorted.length - 1; i >= 0; i--) {
      const n = byMethod.get(sorted[i]!.method)!.length;
      if (n > most) {
        most = n;
        method = sorted[i]!.method;
      }
    }
    return { method, count: most, value: null, from: null, to: null };
  }
  const same = byMethod.get(method)!;
  const latest = same.slice(-MIN_TESTS);
  return {
    method,
    count: same.length,
    value: median(latest.map((r) => r.valueCanonical)),
    from: latest[0]!.assessedOn,
    to: latest.at(-1)!.assessedOn,
  };
}

/**
 * Score for one test: the share of the target reached, capped at 100. For a
 * time, target ÷ yours; for a height or distance, yours ÷ target. So 3.30 s
 * against a 3.00 s target is 91%, and 45 cm against 50 cm is 90%.
 */
export function testScore(current: number, target: number, better: Better): number {
  if (!(current > 0) || !(target > 0)) return 0;
  const ratio = better === "lower" ? target / current : current / target;
  return Math.min(100, Math.max(0, ratio * 100));
}

export function computeReadiness(input: ReadinessInput): ReadinessReport {
  const athlete: AthleteFit = {
    positionId: input.positionId,
    positionGroup: input.positionGroup,
    competitionLevel: input.competitionLevel,
    sex: input.sex,
  };
  const todayT = dayTime(input.today);

  const tests: TestReadiness[] = input.tests.map((test) => {
    const match = matchBenchmark(input.benchmarks, test.id, athlete);
    const lvl = currentLevel(input.results.filter((r) => r.definitionId === test.id));
    const flags: ReadinessFlag[] = [];
    if (lvl.method === "hand_timed") {
      flags.push({
        code: "hand_timing",
        message: "Hand-timed sprints usually read faster than timing gates, so your real gap may be bigger than shown.",
      });
    }
    if (lvl.to && (todayT - dayTime(lvl.to)) / DAY_MS > STALE_DAYS) {
      flags.push({ code: "old_tests", message: `Your latest ${test.name} test is more than ${Math.round(STALE_DAYS / 30)} months old.` });
    }
    if (match && match.level === "other") {
      flags.push({
        code: "broad_benchmark",
        message: `No ${test.name} benchmark for your level yet, so this compares you with players at another level.`,
      });
    } else if (match && (match.scope === "sport" || match.level === "any") && (athlete.positionId || athlete.competitionLevel)) {
      flags.push({
        code: "broad_benchmark",
        message: `No ${test.name} benchmark for your exact position and level yet, so this uses a broader one.`,
      });
    }
    const testsNeeded = lvl.value === null ? Math.max(0, MIN_TESTS - lvl.count) : 0;
    const base = {
      test,
      match,
      method: lvl.method,
      sameMethodCount: lvl.count,
      testsNeeded,
      current: lvl.value,
      currentFrom: lvl.from,
      currentTo: lvl.to,
      flags,
    };
    if (!match) {
      return { ...base, status: "no_benchmark" as const, target: null, score: null, gap: null, met: false };
    }
    const target = match.benchmark.valueCanonical;
    if (lvl.value === null) {
      return { ...base, status: "needs_tests" as const, target, score: null, gap: null, met: false };
    }
    const score = testScore(lvl.value, target, test.better);
    const raw = test.better === "lower" ? lvl.value - target : target - lvl.value;
    const gap = Math.max(0, raw);
    return { ...base, status: "scored" as const, target, score, gap, met: gap === 0 };
  });

  const benchmarked = tests.filter((t) => t.match);
  const scored = tests.filter((t) => t.status === "scored");
  const flags = dedupe(tests.flatMap((t) => t.flags));

  let status: ReadinessStatus;
  let score: number | null = null;
  let summary: string;
  let nextStep: string;

  const sexSpecificExists = input.benchmarks.some((b) => b.sex !== null && input.tests.some((t) => t.id === b.definitionId));
  if (benchmarked.length === 0 && input.sex === null && sexSpecificExists) {
    status = "choose_benchmarks";
    summary = "Studies report men and women separately. Choose which benchmarks to compare with to get a score.";
    nextStep = "Choose men's or women's benchmarks in your profile.";
  } else if (benchmarked.length === 0) {
    status = "no_benchmarks";
    summary = input.positionId
      ? "There are no reviewed benchmarks for your position yet, so there's no readiness score to show."
      : "There are no reviewed benchmarks for your sport yet, so there's no readiness score to show.";
    nextStep = input.positionId
      ? "Keep logging tests. Your score appears as soon as benchmarks for your position are added."
      : "Add your position in your profile, and keep logging tests.";
  } else if (scored.length < benchmarked.length) {
    status = "needs_tests";
    const waiting = benchmarked.filter((t) => t.status !== "scored");
    summary = `Your score appears once each test has ${MIN_TESTS} results measured the same way.`;
    nextStep = waiting.map((t) => needsLine(t)).join(" ");
  } else {
    status = "ready";
    score = scored.reduce((s, t) => s + t.score!, 0) / scored.length;
    const weakest = [...scored].sort((a, b) => a.score! - b.score!)[0]!;
    const allMet = scored.every((t) => t.met);
    summary = allMet
      ? `You meet the benchmark on ${scored.length === 1 ? "your test" : `all ${scored.length} tests`}.`
      : `Your biggest gap is the ${weakest.test.name}: ${round(weakest.gap!, weakest.test.unit === "s" ? 2 : 1)} ${weakest.test.unit} from the benchmark.`;
    nextStep = allMet
      ? "Retest in 3–4 weeks to show it holds."
      : `Focus on your ${weakest.test.name}, and retest it the same way in 3–4 weeks.`;
  }

  return {
    status,
    score,
    tests,
    benchmarkedCount: benchmarked.length,
    scoredCount: scored.length,
    flags,
    summary,
    nextStep,
  };
}

/** The score as it stood after one day's tests. */
export interface ReadinessPoint {
  /** The day a counted test moved the score to this value, or confirmed it. */
  date: string;
  t: number;
  /** 0–100, exact. */
  score: number;
  /** What each scored test contributed that day. */
  tests: { id: string; name: string; unit: string; method: string; current: number; score: number }[];
}

/**
 * The score on every day it could have changed, oldest first. Each one is
 * worked out by the same rules as today's, using only the tests logged by that
 * day, so nothing is filled in before there were enough. A test that didn't
 * count (another timing method, say) adds no point. The profile is the one
 * given: a changed position or level re-scores the past too, so every point is
 * against the same benchmarks.
 */
export function readinessHistory(input: ReadinessInput): ReadinessPoint[] {
  const counted = new Set(input.tests.map((t) => t.id));
  const results = byDate(input.results.filter((r) => counted.has(r.definitionId)));
  const out: ReadinessPoint[] = [];
  let before = "";
  for (const date of new Set(results.map((r) => r.assessedOn))) {
    const r = computeReadiness({ ...input, results: results.filter((x) => x.assessedOn <= date), today: date });
    if (r.score === null) continue;
    const scored = r.tests.filter((t) => t.status === "scored");
    const basis = JSON.stringify(scored.map((t) => [t.method, t.sameMethodCount]));
    if (basis === before) continue;
    before = basis;
    out.push({
      date,
      t: dayTime(date),
      score: r.score,
      tests: scored.map((t) => ({ id: t.test.id, name: t.test.name, unit: t.test.unit, method: t.method!, current: t.current!, score: t.score! })),
    });
  }
  return out;
}

function needsLine(t: TestReadiness): string {
  const n = t.testsNeeded;
  const how = t.method ? ` measured by ${t.method.replace(/_/g, " ")}` : "";
  return `Log ${n}${t.sameMethodCount > 0 ? " more" : ""} ${t.test.name} ${n === 1 ? "test" : "tests"}${how}.`;
}

function dedupe(flags: ReadinessFlag[]): ReadinessFlag[] {
  const seen = new Set<string>();
  return flags.filter((f) => (seen.has(f.message) ? false : (seen.add(f.message), true)));
}
