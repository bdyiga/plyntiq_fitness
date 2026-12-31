import {
  createWorkoutSchema,
  fromKg,
  MAX_SETS_PER_WORKOUT,
  toKg,
  type CreateWorkoutInput,
  type ExerciseDto,
  type WeightUnit,
  type WorkoutDto,
} from "@plyntiq/shared";
import { issuesByPath, localToday } from "./format";
import type { LeftLine } from "./note/read";

/**
 * A workout being ticked off. Plain data with no React in it, so anything
 * that can list exercises and sets (an earlier workout, a quick note) can
 * make one and hand it to the same screen. A set with no weight yet has
 * `load: null`, and can't be ticked until it gets one.
 */
export interface WorkoutDraft {
  v: 1;
  /** Becomes the saved workout's ID, so saving twice makes one workout. */
  id: string;
  name: string;
  exercises: DraftExercise[];
  note: string;
  /** A day the athlete chose; null means the day of the last tick. */
  date: string | null;
  tickedOn: string | null;
  /** The quick note it was read from, and the lines that couldn't be used. */
  typed?: { text: string; left: LeftLine[] };
}

export interface DraftExercise {
  exerciseId: string;
  name: string;
  sets: DraftSet[];
  /** The athlete's own words for it in a quick note. */
  said?: string;
}

export interface DraftSet {
  reps: number;
  load: number | null;
  unit: WeightUnit;
  rpe: number | null;
  done: boolean;
}

const LOAD_MAX = 2000;
export const REPS_MAX = 100;
export const stepFor = (unit: WeightUnit) => (unit === "kg" ? 2.5 : 5);

export const blankDraft = (): WorkoutDraft => ({ v: 1, id: crypto.randomUUID(), name: "New workout", exercises: [], note: "", date: null, tickedOn: null });

/** One entry per exercise, in the order they first come up; sets keep their own reps, weight and unit. */
export function byExercise(workout: WorkoutDto) {
  const out: { exerciseId: string; name: string; sets: WorkoutDto["sets"] }[] = [];
  for (const s of workout.sets) {
    const e = out.find((x) => x.exerciseId === s.exerciseId);
    if (e) e.sets.push(s);
    else out.push({ exerciseId: s.exerciseId, name: s.exerciseName, sets: [s] });
  }
  return out;
}

const toDraftSets = (sets: WorkoutDto["sets"]): DraftSet[] => sets.map((s) => ({ reps: s.reps, load: s.loadValue, unit: s.loadUnit, rpe: null, done: false }));

/** Last time's exercises, sets, reps and weights, with nothing ticked. RPE starts empty: it was about that day. */
export const draftFrom = (workout: WorkoutDto, name: string): WorkoutDraft => ({
  ...blankDraft(),
  name,
  exercises: byExercise(workout).map((e) => ({ exerciseId: e.exerciseId, name: e.name, sets: toDraftSets(e.sets) })),
});

/** An added exercise starts as it was last done, or as 3 sets of 5 waiting for a weight. */
export function newExercise(exercise: ExerciseDto, recent: readonly WorkoutDto[], unit: WeightUnit): DraftExercise {
  for (const w of recent) {
    const before = byExercise(w).find((e) => e.exerciseId === exercise.id);
    if (before) return { exerciseId: exercise.id, name: exercise.name, sets: toDraftSets(before.sets) };
  }
  return { exerciseId: exercise.id, name: exercise.name, sets: Array.from({ length: 3 }, () => ({ reps: 5, load: null, unit, rpe: null, done: false })) };
}

/** "Lower body", "Upper body" or "Full body", from the exercises' own lower-body flag; one exercise gives its name. */
export const sessionName = (workout: WorkoutDto, exercises: readonly ExerciseDto[]) => nameOf(byExercise(workout), exercises);

export function nameOf(all: readonly { exerciseId: string; name: string }[], exercises: readonly ExerciseDto[]): string {
  if (all.length === 1) return all[0]!.name;
  const lower = all.filter((e) => exercises.find((x) => x.id === e.exerciseId)?.isLowerBody).length;
  return lower === 0 ? "Upper body" : lower === all.length ? "Lower body" : "Full body";
}

/** The newest workout for each different set of exercises, newest first. */
export function differentSessions(recent: readonly WorkoutDto[]): WorkoutDto[] {
  const seen = new Set<string>();
  return recent.filter((w) => {
    const key = [...new Set(w.sets.map((s) => s.exerciseId))].sort().join();
    return !seen.has(key) && !!seen.add(key);
  });
}

/* Changes. Each returns a new draft. */

/** Weight, reps and sets set on an exercise reach the sets still to do, or all of them once every set is done. */
export const targets = (e: DraftExercise): DraftSet[] => {
  const left = e.sets.filter((s) => !s.done);
  return left.length ? left : e.sets;
};

/** The set an exercise shows its weight from: the next one to do, or the last once every set is done. */
export const current = (e: DraftExercise): DraftSet => e.sets.find((s) => !s.done) ?? e.sets.at(-1)!;

const editExercise = (d: WorkoutDraft, at: number, change: (e: DraftExercise) => DraftExercise): WorkoutDraft => ({
  ...d,
  exercises: d.exercises.map((e, i) => (i === at ? change(e) : e)),
});

export function editTargets(d: WorkoutDraft, at: number, change: (s: DraftSet) => Partial<DraftSet>): WorkoutDraft {
  return editExercise(d, at, (e) => {
    const t = targets(e);
    return { ...e, sets: e.sets.map((s) => (t.includes(s) ? { ...s, ...change(s) } : s)) };
  });
}

export function editSet(d: WorkoutDraft, at: number, set: number, change: Partial<DraftSet>): WorkoutDraft {
  return editExercise(d, at, (e) => ({ ...e, sets: e.sets.map((s, i) => (i === set ? { ...s, ...change } : s)) }));
}

/** Ticks one set, or with no `set` every set of the exercise. */
export function tick(d: WorkoutDraft, at: number, set?: number): WorkoutDraft {
  const next = editExercise(d, at, (e) => ({ ...e, sets: e.sets.map((s, i) => (set === undefined || i === set ? { ...s, done: true } : s)) }));
  return { ...next, tickedOn: localToday() };
}

export const addSet = (d: WorkoutDraft, at: number) =>
  countSets(d) >= MAX_SETS_PER_WORKOUT ? d : editExercise(d, at, (e) => ({ ...e, sets: [...e.sets, { ...e.sets.at(-1)!, rpe: null, done: false }] }));

/** Removes one set, by default the last one still to do; removing an exercise's only set removes the exercise. */
export function removeSet(d: WorkoutDraft, at: number, set = d.exercises[at]!.sets.lastIndexOf(targets(d.exercises[at]!).at(-1)!)): WorkoutDraft {
  if (d.exercises[at]!.sets.length === 1) return removeExercise(d, at);
  return editExercise(d, at, (e) => ({ ...e, sets: e.sets.filter((_, i) => i !== set) }));
}

export const removeExercise = (d: WorkoutDraft, at: number): WorkoutDraft => ({ ...d, exercises: d.exercises.filter((_, i) => i !== at) });

/** The same sets under another exercise, for a name that was read wrong. */
export const swapExercise = (d: WorkoutDraft, at: number, to: ExerciseDto) => editExercise(d, at, (e) => ({ ...e, exerciseId: to.id, name: to.name }));

export const addExercise = (d: WorkoutDraft, e: DraftExercise): WorkoutDraft => {
  const room = MAX_SETS_PER_WORKOUT - countSets(d);
  return room > 0 ? { ...d, exercises: [...d.exercises, { ...e, sets: e.sets.slice(0, room) }] } : d;
};

export const stepLoad = (s: DraftSet, direction: 1 | -1) => Math.min(LOAD_MAX, Math.max(0, Number(((s.load ?? 0) + direction * stepFor(s.unit)).toFixed(2))));

/** kg to lb or back, to the nearest half: 100 kg reads 220.5 lb. */
export const inUnit = (s: DraftSet, unit: WeightUnit): Partial<DraftSet> =>
  s.unit === unit ? {} : { unit, load: s.load === null ? null : Math.min(LOAD_MAX, Math.round(fromKg(toKg(s.load, s.unit), unit) * 2) / 2) };

/** What someone typed as a weight; undefined while it isn't one. */
export function parseLoad(text: string): number | null | undefined {
  const t = text.trim().replace(",", ".");
  if (t === "") return null;
  const n = Number(t);
  return /^\d*\.?\d*$/.test(t) && Number.isFinite(n) && n <= LOAD_MAX ? n : undefined;
}

export const countSets = (d: WorkoutDraft) => d.exercises.reduce((n, e) => n + e.sets.length, 0);
export const countDone = (d: WorkoutDraft) => d.exercises.reduce((n, e) => n + e.sets.filter((s) => s.done).length, 0);

/** The ticked sets as the API takes them, or the first thing wrong. */
export function finish(d: WorkoutDraft): { input: CreateWorkoutInput & { id: string } } | { problem: string } {
  const sets = d.exercises.flatMap((e) =>
    e.sets.filter((s) => s.done).map((s) => ({ exerciseId: e.exerciseId, reps: s.reps, loadValue: s.load ?? undefined, loadUnit: s.unit, rpe: s.rpe })),
  );
  if (!sets.length) return { problem: "Tick at least one set first" };
  const parsed = createWorkoutSchema.safeParse({ id: d.id, workoutDate: d.date ?? d.tickedOn ?? localToday(), notes: d.note, sets });
  if (!parsed.success) return { problem: Object.values(issuesByPath(parsed.error.issues))[0] ?? "Please check the workout" };
  return { input: { ...parsed.data, id: d.id } };
}

/** "4 × 5 at 100 kg", or each set's reps when they differ. */
export function setsText(sets: readonly { reps: number; load: number | null; unit: WeightUnit }[]): string {
  const at = (s: (typeof sets)[number]) => (s.load ? `${s.load} ${s.unit}` : "body weight");
  const loads = new Set(sets.map(at));
  const reps = new Set(sets.map((s) => s.reps));
  if (loads.size > 1) return sets.map((s) => `${s.reps} at ${at(s)}`).join(", ");
  return `${reps.size > 1 ? sets.map((s) => s.reps).join(", ") : `${sets.length} × ${sets[0]!.reps}`} at ${at(sets[0]!)}`;
}

/** The ticked sets, one line per exercise. */
export const doneLines = (d: WorkoutDraft) =>
  d.exercises.map((e) => ({ name: e.name, sets: e.sets.filter((s) => s.done) })).filter((e) => e.sets.length).map((e) => ({ name: e.name, text: setsText(e.sets) }));

/** "Today", "Yesterday", "Monday", then "14 Dec". */
export function dayName(date: string, today = localToday()): string {
  const ago = Math.round((Date.parse(today) - Date.parse(date)) / 86_400_000);
  if (ago <= 0) return "Today";
  if (ago === 1) return "Yesterday";
  return new Date(`${date}T00:00:00Z`).toLocaleDateString(undefined, ago < 7 ? { weekday: "long", timeZone: "UTC" } : { day: "numeric", month: "short", timeZone: "UTC" });
}
