import type { AssessmentResultDto, ConditioningSessionDto, WorkoutDto } from "@plyntiq/shared";

/**
 * Deterministic analytics (spec Part V). No AI here: every number the app
 * shows comes from these functions, and they work with the AI provider off.
 */

export const DAY_MS = 86_400_000;

/** A dated measurement in a canonical unit, with a link back to its record. */
export interface Point {
  date: string;
  /** UTC midnight of `date`, for charts and windows. */
  t: number;
  value: number;
  ref: { kind: "workout" | "assessment" | "conditioning"; id: string };
  /** How it was measured (assessments only). */
  method?: string;
  /** Short human description of what produced the value. */
  detail: string;
}

export const dayTime = (date: string) => Date.parse(`${date}T00:00:00Z`);
export const isoDay = (t: number) => new Date(t).toISOString().slice(0, 10);

/** Monday of the week containing `date` (UTC), as YYYY-MM-DD. */
export function weekStart(date: string): string {
  const t = dayTime(date);
  const dow = (new Date(t).getUTCDay() + 6) % 7;
  return isoDay(t - dow * DAY_MS);
}

/**
 * Epley estimate: weight × (1 + reps / 30). An estimate, not a measured max.
 * Only sets of 1–10 reps with a load are used; higher-rep sets overestimate.
 */
export function estimateOneRepMax(loadKg: number, reps: number): number | null {
  if (!(loadKg > 0) || !Number.isInteger(reps) || reps < 1 || reps > 10) return null;
  return reps === 1 ? loadKg : loadKg * (1 + reps / 30);
}

/** Best estimated 1RM per workout for the chosen exercises. */
export function strengthSeries(workouts: readonly WorkoutDto[], include: (exerciseId: string) => boolean): Point[] {
  const out: Point[] = [];
  for (const w of workouts) {
    let best: { e1rm: number; reps: number; kg: number; name: string } | null = null;
    for (const s of w.sets) {
      if (!include(s.exerciseId)) continue;
      const e = estimateOneRepMax(s.loadKg, s.reps);
      if (e !== null && (!best || e > best.e1rm)) best = { e1rm: e, reps: s.reps, kg: s.loadKg, name: s.exerciseName };
    }
    if (best) {
      out.push({
        date: w.workoutDate,
        t: dayTime(w.workoutDate),
        value: best.e1rm,
        ref: { kind: "workout", id: w.id },
        detail: `${best.name}: ${best.reps} × ${round(best.kg, 1)} kg`,
      });
    }
  }
  return byTime(out);
}

/** Weekly volume (reps × kg) for the chosen exercises; weeks with none are left out. */
export function weeklyVolume(workouts: readonly WorkoutDto[], include: (exerciseId: string) => boolean): Point[] {
  const weeks = new Map<string, { kg: number; sessions: number; lastId: string }>();
  for (const w of workouts) {
    const kg = w.sets.filter((s) => include(s.exerciseId)).reduce((sum, s) => sum + s.reps * s.loadKg, 0);
    if (kg <= 0) continue;
    const key = weekStart(w.workoutDate);
    const cur = weeks.get(key) ?? { kg: 0, sessions: 0, lastId: w.id };
    weeks.set(key, { kg: cur.kg + kg, sessions: cur.sessions + 1, lastId: w.id });
  }
  return byTime(
    [...weeks].map(([date, v]) => ({
      date,
      t: dayTime(date),
      value: v.kg,
      ref: { kind: "workout" as const, id: v.lastId },
      detail: `Week of ${date}: ${v.sessions} ${v.sessions === 1 ? "session" : "sessions"}`,
    })),
  );
}

/**
 * Weekly session-RPE load (minutes × CR-10 RPE). A subjective workload
 * estimate, not a physiological measurement.
 */
export function weeklyConditioningLoad(sessions: readonly ConditioningSessionDto[]): Point[] {
  const weeks = new Map<string, { load: number; n: number; lastId: string }>();
  for (const s of sessions) {
    const key = weekStart(s.sessionDate);
    const cur = weeks.get(key) ?? { load: 0, n: 0, lastId: s.id };
    weeks.set(key, { load: cur.load + (s.durationS / 60) * s.sessionRpe, n: cur.n + 1, lastId: s.id });
  }
  return byTime(
    [...weeks].map(([date, v]) => ({
      date,
      t: dayTime(date),
      value: v.load,
      ref: { kind: "conditioning" as const, id: v.lastId },
      detail: `Week of ${date}: ${v.n} ${v.n === 1 ? "session" : "sessions"}`,
    })),
  );
}

/** Results for one assessment, in its canonical unit (s or cm). */
export function assessmentSeries(results: readonly AssessmentResultDto[], definitionId: string): Point[] {
  return byTime(
    results
      .filter((r) => r.definitionId === definitionId)
      .map((r) => ({
        date: r.assessedOn,
        t: dayTime(r.assessedOn),
        value: r.valueCanonical,
        ref: { kind: "assessment" as const, id: r.id },
        method: r.method,
        detail: `${r.value} ${r.unit}`,
      })),
  );
}

export function inWindow(points: readonly Point[], fromT: number, toT: number): Point[] {
  return points.filter((p) => p.t >= fromT && p.t <= toT);
}

export function round(n: number, decimals = 1): number {
  const f = 10 ** decimals;
  return Math.round(n * f) / f;
}

function byTime<T extends { t: number }>(a: T[]): T[] {
  return a.sort((x, y) => x.t - y.t);
}
