import { DAY_MS, round, type Point } from "./series";

export type Better = "higher" | "lower";

export interface Change {
  baseline: number;
  current: number;
  baselineDate: string;
  currentDate: string;
  absolute: number;
  /** Signed percentage change from baseline. */
  percent: number;
  direction: "better" | "worse" | "same";
}

/** Percentage change, signed. Same-value pairs are 0. */
export function percentChange(baseline: number, current: number): number {
  if (baseline === 0) return 0;
  return ((current - baseline) / baseline) * 100;
}

export function describeChange(first: Point, last: Point, better: Better): Change {
  const absolute = last.value - first.value;
  const percent = percentChange(first.value, last.value);
  // Under 0.5% is within what we can't tell apart from noise in one athlete's data.
  const direction =
    Math.abs(percent) < 0.5 ? "same" : (better === "higher" ? absolute > 0 : absolute < 0) ? "better" : "worse";
  return {
    baseline: first.value,
    current: last.value,
    baselineDate: first.date,
    currentDate: last.date,
    absolute,
    percent,
    direction,
  };
}

export interface QualityFlag {
  code: "too_few_tests" | "too_few_training" | "short_period" | "mixed_methods" | "hand_timing" | "large_gap" | "no_data";
  message: string;
}

/** Minimum same-method tests before the engine compares (owner may tune). */
export const MIN_TESTS = 3;
export const MIN_SPAN_DAYS = 28;
export const MAX_GAP_DAYS = 42;

/**
 * Checks that decide how much an athlete can read into a comparison.
 * These are rules, not confidence scores: the spec forbids made-up statistics.
 */
export function evaluateDataQuality(performance: readonly Point[], training: readonly Point[]): QualityFlag[] {
  const flags: QualityFlag[] = [];
  if (performance.length === 0 && training.length === 0) {
    return [{ code: "no_data", message: "Nothing logged in this period yet." }];
  }
  if (performance.length < MIN_TESTS) {
    flags.push({ code: "too_few_tests", message: `Only ${performance.length} ${performance.length === 1 ? "test" : "tests"} in this period. Comparisons need at least ${MIN_TESTS}.` });
  }
  if (training.length < 2) {
    flags.push({ code: "too_few_training", message: "Fewer than 2 training data points in this period." });
  }
  if (performance.length >= 2 && (performance.at(-1)!.t - performance[0]!.t) / DAY_MS < MIN_SPAN_DAYS) {
    flags.push({ code: "short_period", message: `Tests cover less than ${MIN_SPAN_DAYS / 7} weeks, too short to see a training effect.` });
  }
  const methods = new Set(performance.map((p) => p.method).filter(Boolean));
  if (methods.size > 1) {
    flags.push({ code: "mixed_methods", message: "Tests were measured in different ways, so they aren't directly comparable." });
  }
  if (methods.has("hand_timed")) {
    flags.push({ code: "hand_timing", message: "Some sprints were hand-timed, which is less precise than timing gates." });
  }
  for (let i = 1; i < performance.length; i++) {
    if ((performance[i]!.t - performance[i - 1]!.t) / DAY_MS > MAX_GAP_DAYS) {
      flags.push({ code: "large_gap", message: `There is a gap of more than ${MAX_GAP_DAYS / 7} weeks between tests.` });
      break;
    }
  }
  return flags;
}

export interface MetricMeta {
  label: string;
  unit: string;
  better: Better;
  decimals: number;
}

export interface TranslationInsight {
  training: Change | null;
  performance: Change | null;
  flags: QualityFlag[];
  relationship: "moved_together" | "training_only" | "performance_only" | "neither" | "not_enough_data";
  summary: string;
  limitations: string[];
  nextStep: string;
}

const CAUSATION =
  "Changing together doesn't show that one caused the other: sleep, skill work, games and how you were tested all matter too.";

function phrase(meta: MetricMeta, c: Change): string {
  const pct = round(Math.abs(c.percent), 1);
  if (c.direction === "same") return `your ${meta.label} held steady`;
  const verb = meta.better === "lower" ? (c.absolute < 0 ? "dropped" : "rose") : c.absolute > 0 ? "rose" : "fell";
  return `your ${meta.label} ${verb} ${pct}% (${round(c.baseline, meta.decimals)} to ${round(c.current, meta.decimals)} ${meta.unit})`;
}

/**
 * Lines up a training metric and a performance metric over the same window.
 * It reports what moved, never why, and says what to measure next.
 */
export function compareTrainingAndPerformance(
  training: readonly Point[],
  performance: readonly Point[],
  trainingMeta: MetricMeta,
  performanceMeta: MetricMeta,
): TranslationInsight {
  const flags = evaluateDataQuality(performance, training);
  const t = training.length >= 2 ? describeChange(training[0]!, training.at(-1)!, trainingMeta.better) : null;
  const p = performance.length >= 2 ? describeChange(performance[0]!, performance.at(-1)!, performanceMeta.better) : null;
  const enough = performance.length >= MIN_TESTS && training.length >= 2;

  const limitations = [CAUSATION, ...flags.map((f) => f.message)];
  if (trainingMeta.label.includes("estimated")) {
    limitations.push("Estimated 1RM uses the Epley formula on sets of 10 reps or fewer; it isn't a tested max.");
  }

  let relationship: TranslationInsight["relationship"] = "not_enough_data";
  let summary: string;
  if (!enough || !t || !p) {
    summary = `Not enough data yet to line up ${trainingMeta.label} with ${performanceMeta.label} in this period.`;
  } else {
    const tGood = t.direction === "better";
    const pGood = p.direction === "better";
    relationship = tGood && pGood ? "moved_together" : tGood ? "training_only" : pGood ? "performance_only" : "neither";
    const lead = `Over this period, ${phrase(trainingMeta, t)}, and ${phrase(performanceMeta, p)}.`;
    const tail =
      relationship === "moved_together"
        ? " Both moved in the direction you want over the same period."
        : relationship === "training_only"
          ? ` Your training improved, but your ${performanceMeta.label} didn't improve over this period.`
          : relationship === "performance_only"
            ? ` Your ${performanceMeta.label} improved while this training metric didn't.`
            : " Neither moved in the direction you want over this period.";
    summary = lead + tail;
  }

  const nextStep =
    performance.length < MIN_TESTS
      ? `Log another ${performanceMeta.label} test, measured the same way, in about 2 weeks.`
      : flags.some((f) => f.code === "mixed_methods" || f.code === "hand_timing")
        ? `Retest your ${performanceMeta.label} with one method (timing gates if you can) to make results comparable.`
        : `Retest your ${performanceMeta.label} in 3–4 weeks to see whether the trend holds.`;

  return { training: t, performance: p, flags, relationship, summary, limitations, nextStep };
}

export interface PeriodSummary {
  count: number;
  mean: number | null;
  from: string | null;
  to: string | null;
}

export interface PeriodComparison {
  baseline: PeriodSummary;
  current: PeriodSummary;
  absolute: number | null;
  percent: number | null;
  direction: Change["direction"] | null;
  trainingBetween: number;
  flags: QualityFlag[];
}

function summarize(points: readonly Point[]): PeriodSummary {
  if (!points.length) return { count: 0, mean: null, from: null, to: null };
  return {
    count: points.length,
    mean: points.reduce((s, p) => s + p.value, 0) / points.length,
    from: points[0]!.date,
    to: points.at(-1)!.date,
  };
}

/**
 * Before-and-after: averages the tests before and from `splitT`, and counts
 * training sessions in between. Missing periods stay missing (no filling in).
 */
export function comparePeriods(
  performance: readonly Point[],
  trainingSessions: readonly { t: number }[],
  splitT: number,
  better: Better,
): PeriodComparison {
  const before = performance.filter((p) => p.t < splitT);
  const after = performance.filter((p) => p.t >= splitT);
  const b = summarize(before);
  const a = summarize(after);
  const flags: QualityFlag[] = [];
  if (!b.count || !a.count) flags.push({ code: "too_few_tests", message: "Each period needs at least one test." });
  const methods = new Set(performance.map((p) => p.method).filter(Boolean));
  if (methods.size > 1) flags.push({ code: "mixed_methods", message: "Tests were measured in different ways." });
  let absolute: number | null = null;
  let percent: number | null = null;
  let direction: Change["direction"] | null = null;
  if (b.mean !== null && a.mean !== null) {
    absolute = a.mean - b.mean;
    percent = percentChange(b.mean, a.mean);
    direction = Math.abs(percent) < 0.5 ? "same" : (better === "higher" ? absolute > 0 : absolute < 0) ? "better" : "worse";
  }
  const lastBefore = before.at(-1)?.t ?? -Infinity;
  const firstAfter = after[0]?.t ?? Infinity;
  const trainingBetween = trainingSessions.filter((s) => s.t > lastBefore && s.t < firstAfter).length;
  return { baseline: b, current: a, absolute, percent, direction, trainingBetween, flags };
}
