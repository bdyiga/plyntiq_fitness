import {
  assessmentSeries,
  strengthSeries,
  weeklyConditioningLoad,
  weeklyVolume,
  type MetricMeta,
  type Point,
} from "@plyntiq/analytics";
import {
  EXERCISES,
  fromCm,
  fromKg,
  heightUnitFor,
  type AssessmentResultDto,
  type AthleticGoalId,
  type ConditioningSessionDto,
  type ExerciseDto,
  type WeightUnit,
  type WorkoutDto,
} from "@plyntiq/shared";

/** Everything the analytics screens read. Real athletes get it from the API; the landing demo from sample data. */
export interface TrainingData {
  workouts: WorkoutDto[];
  assessments: AssessmentResultDto[];
  conditioning: ConditioningSessionDto[];
  exercises: ExerciseDto[];
  weightUnit: WeightUnit;
  /** The "today" the periods count back from (YYYY-MM-DD). */
  today: string;
}

export interface Metric {
  id: string;
  meta: MetricMeta;
  /** One-line note shown with the chart. */
  note: string;
  series: (d: TrainingData) => Point[];
}

function exerciseLookup(d: TrainingData) {
  const all = new Map<string, { category: string; isLowerBody: boolean }>();
  for (const e of EXERCISES) all.set(e.id, e);
  for (const e of d.exercises) all.set(e.id, e);
  return all;
}

/**
 * The athlete's most-logged exercise among those that match. Mixing, say,
 * back and front squats in one line would show exercise swaps as strength changes.
 */
export function mainExercise(d: TrainingData, match: (exerciseId: string) => boolean): string | null {
  const counts = new Map<string, number>();
  for (const w of d.workouts) for (const s of w.sets) if (match(s.exerciseId)) counts.set(s.exerciseId, (counts.get(s.exerciseId) ?? 0) + 1);
  let best: string | null = null;
  for (const [id, n] of counts) if (best === null || n > counts.get(best)!) best = id;
  return best;
}

const inWeight = (d: TrainingData, pts: Point[]) =>
  d.weightUnit === "kg" ? pts : pts.map((p) => ({ ...p, value: fromKg(p.value, d.weightUnit) }));

export const TRAINING_METRICS: Metric[] = [
  {
    id: "squat_e1rm",
    meta: { label: "estimated squat 1RM", unit: "kg", better: "higher", decimals: 1 },
    note: "Best Epley estimate per session from your most-logged squat, sets of 10 reps or fewer.",
    series: (d) => {
      const ex = exerciseLookup(d);
      const main = mainExercise(d, (id) => ex.get(id)?.category === "squat");
      return main ? inWeight(d, strengthSeries(d.workouts, (id) => id === main)) : [];
    },
  },
  {
    id: "lower_volume",
    meta: { label: "weekly lower-body volume", unit: "kg", better: "higher", decimals: 0 },
    note: "Reps × load for lower-body exercises, summed by week.",
    series: (d) => {
      const ex = exerciseLookup(d);
      return inWeight(d, weeklyVolume(d.workouts, (id) => ex.get(id)?.isLowerBody === true));
    },
  },
  {
    id: "conditioning_load",
    meta: { label: "weekly conditioning load", unit: "load", better: "higher", decimals: 0 },
    note: "Minutes × session RPE, summed by week. A subjective estimate, not a physiological measure.",
    series: (d) => weeklyConditioningLoad(d.conditioning),
  },
];

export const PERFORMANCE_METRICS: Metric[] = [
  {
    id: "sprint_20m",
    meta: { label: "20 m sprint time", unit: "s", better: "lower", decimals: 2 },
    note: "Lower is better.",
    series: (d) => assessmentSeries(d.assessments, "sprint_20m"),
  },
  {
    id: "vertical_jump",
    meta: { label: "vertical jump", unit: "cm", better: "higher", decimals: 1 },
    note: "Higher is better.",
    series: (d) => {
      const pts = assessmentSeries(d.assessments, "vertical_jump");
      const unit = heightUnitFor(d.weightUnit);
      return unit === "cm" ? pts : pts.map((p) => ({ ...p, value: fromCm(p.value, unit) }));
    },
  },
];

/** Display unit for a metric under the athlete's unit preference. */
export function unitFor(m: Metric, d: Pick<TrainingData, "weightUnit">): string {
  if (m.meta.unit === "kg") return d.weightUnit;
  if (m.meta.unit === "cm") return heightUnitFor(d.weightUnit);
  return m.meta.unit;
}

export const metaFor = (m: Metric, d: Pick<TrainingData, "weightUnit">): MetricMeta => ({ ...m.meta, unit: unitFor(m, d) });

/** Sensible starting comparison for each goal. */
export const GOAL_DEFAULTS: Record<AthleticGoalId, { training: string; performance: string }> = {
  acceleration: { training: "squat_e1rm", performance: "sprint_20m" },
  max_strength: { training: "squat_e1rm", performance: "vertical_jump" },
  lower_body_power: { training: "squat_e1rm", performance: "vertical_jump" },
  conditioning: { training: "conditioning_load", performance: "sprint_20m" },
};

export const PERIODS = [
  { id: "4", label: "4 wk", weeks: 4 },
  { id: "8", label: "8 wk", weeks: 8 },
  { id: "12", label: "12 wk", weeks: 12 },
  { id: "all", label: "All", weeks: null },
] as const;
export type PeriodId = (typeof PERIODS)[number]["id"];

/** End of the analysis window: the end of tomorrow (UTC), since dates up to tomorrow are accepted. */
export const periodEnd = (today: string) => Date.parse(`${today}T00:00:00Z`) + 86_400_000;

export function periodStart(today: string, period: PeriodId): number {
  const weeks = PERIODS.find((p) => p.id === period)!.weeks;
  return weeks === null ? -Infinity : Date.parse(`${today}T00:00:00Z`) - weeks * 7 * 86_400_000;
}

export const formatValue = (v: number, decimals: number) =>
  v.toLocaleString(undefined, { minimumFractionDigits: decimals, maximumFractionDigits: decimals });

export function shortDate(date: string) {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString(undefined, { day: "numeric", month: "short", timeZone: "UTC" });
}
