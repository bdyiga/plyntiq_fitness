import {
  createAssessmentSchema,
  createConditioningSchema,
  createWorkoutSchema,
  EXERCISES,
  type AssessmentResultDto,
  type ConditioningSessionDto,
  type CreateAssessmentInput,
  type CreateConditioningInput,
  type CreateWorkoutInput,
  type ExerciseDto,
  type WorkoutDto,
} from "@plyntiq/shared";

/**
 * Fixed-template CSV import (spec Part VIII), done in the browser: parse,
 * validate with the same schemas as the forms, preview, flag duplicates, then
 * save through the normal create endpoints. Nothing is evaluated or stored raw.
 */

export const MAX_FILE_BYTES = 1024 * 1024;
export const MAX_ROWS = 1000;

export const TEMPLATES = {
  assessments: {
    label: "Sprint and jump tests",
    columns: ["date", "test", "value", "unit", "method", "surface", "footwear", "notes"],
    example: "2026-10-05,sprint_20m,3.21,s,timing_gates,grass,boots,\n2026-10-05,vertical_jump,55,cm,jump_mat,,,",
    help: "test: sprint_20m or vertical_jump. unit: s, cm or in. method: hand_timed, timing_gates, video_app, jump_mat, force_plate, wall_reach or other.",
  },
  conditioning: {
    label: "Conditioning sessions",
    columns: ["date", "type", "duration_min", "distance", "distance_unit", "session_rpe", "notes"],
    example: "2026-10-07,intervals,25,4.2,km,7,\n2026-10-09,run,30,,,5,easy",
    help: "type: run, sprint, intervals or other. session_rpe: 0–10. Distance and its unit (m, km, mi) go together or both stay empty.",
  },
  workouts: {
    label: "Strength workouts",
    columns: ["date", "exercise", "reps", "load", "unit", "rpe"],
    example: "2026-10-06,Back squat,5,100,kg,8\n2026-10-06,Back squat,5,100,kg,\n2026-10-06,Romanian deadlift,8,80,kg,",
    help: "One row per set. Rows with the same date become one workout. exercise: a name from the exercise list or one of your custom exercises. unit: kg or lb.",
  },
} as const;
export type ImportKind = keyof typeof TEMPLATES;

/** RFC 4180-style parser: quoted fields, escaped quotes, CRLF, BOM. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const s = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < s.length; i++) {
    const c = s[i]!;
    if (quoted) {
      if (c === '"' && s[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"' && field === "") quoted = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && s[i + 1] === "\n") i++;
      row.push(field); field = "";
      if (row.some((f) => f.trim() !== "")) rows.push(row);
      row = [];
    } else field += c;
  }
  row.push(field);
  if (row.some((f) => f.trim() !== "")) rows.push(row);
  return rows;
}

export interface PreviewRow<T> {
  /** 1-based line numbers in the file (a workout spans several). */
  lines: number[];
  summary: string;
  input: T | null;
  errors: string[];
  duplicate: boolean;
}

export interface Preview<T> {
  kind: ImportKind;
  fileError: string | null;
  rows: PreviewRow<T>[];
}

const num = (v: string | undefined) => (v === undefined || v.trim() === "" ? undefined : Number(v.trim()));
const opt = (v: string | undefined) => (v === undefined || v.trim() === "" ? null : v.trim());
const issues = (e: { issues: { path: PropertyKey[]; message: string }[] }) =>
  e.issues.map((i) => (i.path.length ? `${i.path.join(".")}: ${i.message}` : i.message));

function table(text: string, kind: ImportKind): { records: Record<string, string>[]; error: string | null } {
  const rows = parseCsv(text);
  if (!rows.length) return { records: [], error: "The file is empty." };
  const header = rows[0]!.map((h) => h.trim().toLowerCase());
  const expected = TEMPLATES[kind].columns;
  const missing = expected.filter((c) => !header.includes(c));
  const extra = header.filter((h) => !(expected as readonly string[]).includes(h));
  if (missing.length || extra.length) {
    return { records: [], error: `Columns don't match the ${TEMPLATES[kind].label.toLowerCase()} template. Expected: ${expected.join(", ")}.` };
  }
  if (rows.length - 1 > MAX_ROWS) return { records: [], error: `Up to ${MAX_ROWS} rows per file.` };
  return { records: rows.slice(1).map((r) => Object.fromEntries(header.map((h, i) => [h, r[i] ?? ""]))), error: null };
}

export function previewAssessments(text: string, existing: AssessmentResultDto[]): Preview<CreateAssessmentInput> {
  const { records, error } = table(text, "assessments");
  const seen = new Set(existing.map((a) => `${a.definitionId}|${a.assessedOn}|${a.value}|${a.unit}`));
  return {
    kind: "assessments",
    fileError: error,
    rows: records.map((r, i) => {
      const parsed = createAssessmentSchema.safeParse({
        definitionId: r.test?.trim(), assessedOn: r.date?.trim(), value: num(r.value), unit: r.unit?.trim(),
        method: r.method?.trim(), surface: opt(r.surface), footwear: opt(r.footwear), notes: opt(r.notes),
      });
      const key = `${r.test?.trim()}|${r.date?.trim()}|${num(r.value)}|${r.unit?.trim()}`;
      const dup = seen.has(key);
      seen.add(key);
      return {
        lines: [i + 2],
        summary: `${r.date} · ${r.test} ${r.value} ${r.unit}`,
        input: parsed.success ? parsed.data : null,
        errors: parsed.success ? [] : issues(parsed.error),
        duplicate: dup,
      };
    }),
  };
}

export function previewConditioning(text: string, existing: ConditioningSessionDto[]): Preview<CreateConditioningInput> {
  const { records, error } = table(text, "conditioning");
  const seen = new Set(existing.map((c) => `${c.sessionDate}|${c.type}|${Math.round(c.durationS)}`));
  return {
    kind: "conditioning",
    fileError: error,
    rows: records.map((r, i) => {
      const minutes = num(r.duration_min);
      const parsed = createConditioningSchema.safeParse({
        sessionDate: r.date?.trim(), type: r.type?.trim(), durationS: minutes === undefined ? undefined : minutes * 60,
        distanceValue: num(r.distance) ?? null, distanceUnit: opt(r.distance_unit), sessionRpe: num(r.session_rpe), notes: opt(r.notes),
      });
      const key = `${r.date?.trim()}|${r.type?.trim()}|${minutes === undefined ? "" : Math.round(minutes * 60)}`;
      const dup = seen.has(key);
      seen.add(key);
      return {
        lines: [i + 2],
        summary: `${r.date} · ${r.type} ${r.duration_min} min, RPE ${r.session_rpe}`,
        input: parsed.success ? parsed.data : null,
        errors: parsed.success ? [] : issues(parsed.error),
        duplicate: dup,
      };
    }),
  };
}

export function previewWorkouts(text: string, existing: WorkoutDto[], exercises: ExerciseDto[]): Preview<CreateWorkoutInput> {
  const { records, error } = table(text, "workouts");
  const byName = new Map<string, string>();
  for (const e of [...EXERCISES, ...exercises]) {
    byName.set(e.name.toLowerCase(), e.id);
    byName.set(e.id.toLowerCase(), e.id);
  }
  const existingDates = new Set(existing.map((w) => w.workoutDate));
  const groups = new Map<string, { lines: number[]; sets: unknown[]; errors: string[]; names: Set<string> }>();
  records.forEach((r, i) => {
    const date = r.date?.trim() ?? "";
    const g = groups.get(date) ?? { lines: [], sets: [], errors: [], names: new Set<string>() };
    groups.set(date, g);
    g.lines.push(i + 2);
    const exerciseId = byName.get((r.exercise ?? "").trim().toLowerCase());
    if (!exerciseId) g.errors.push(`Line ${i + 2}: unknown exercise "${(r.exercise ?? "").trim()}"`);
    g.names.add((r.exercise ?? "").trim());
    g.sets.push({ exerciseId: exerciseId ?? "", reps: num(r.reps), loadValue: num(r.load), loadUnit: r.unit?.trim(), rpe: num(r.rpe) ?? null });
  });
  return {
    kind: "workouts",
    fileError: error,
    rows: [...groups].map(([date, g]) => {
      const parsed = createWorkoutSchema.safeParse({ workoutDate: date, notes: null, sets: g.sets });
      const errs = g.errors.length ? g.errors : parsed.success ? [] : issues(parsed.error);
      return {
        lines: g.lines,
        summary: `${date} · ${g.sets.length} ${g.sets.length === 1 ? "set" : "sets"}: ${[...g.names].join(", ")}`,
        input: !g.errors.length && parsed.success ? parsed.data : null,
        errors: errs,
        duplicate: existingDates.has(date),
      };
    }),
  };
}
