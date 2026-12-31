import { z } from "zod";
import {
  ASSESSMENT_DEFINITIONS,
  ASSESSMENT_FOOTWEAR,
  ASSESSMENT_METHODS,
  ASSESSMENT_SURFACES,
  ATHLETE_STATUSES,
  ATHLETIC_GOALS,
  BENCHMARK_SEXES,
  COMPETITION_LEVELS,
  CONDITIONING_TYPES,
  DISTANCE_UNITS,
  EXERCISE_CATEGORIES,
  SHARE_LINK_DAYS,
  SHARE_SCOPES,
  SPORT_POSITIONS,
  SPORTS,
  TRAINING_ONLY_SPORT_ID,
  WEIGHT_UNITS,
} from "./catalog";
import { cameraResult, cameraTimingSchema } from "./camera";
import { toAssessmentCanonical } from "./units";

const sportIds = SPORTS.map((s) => s.id) as [string, ...string[]];
const goalIds = ATHLETIC_GOALS.map((g) => g.id) as [string, ...string[]];

/**
 * Bump when the privacy notice changes materially. Registration must send the
 * current version; existing users are re-prompted (future work) when it changes.
 */
export const PRIVACY_POLICY_VERSION = "2026-12-28";


/**
 * `.strict()` rejects unknown keys, so a client cannot smuggle `userId` or
 * other ownership fields into a write.
 */
const positionIds = SPORT_POSITIONS.map((p) => p.id) as [string, ...string[]];

/** Optional choice: missing, null or "" (an unselected form field) all mean "not set". */
function optionalChoice<T extends [string, ...string[]]>(values: T) {
  return z.preprocess((v) => (v === "" ? null : v), z.enum(values).nullish()).transform((v) => v ?? null);
}

export const upsertProfileSchema = z
  .object({
    primarySportId: z.enum(sportIds),
    primaryGoalId: z.enum(goalIds),
    preferredWeightUnit: z.enum(WEIGHT_UNITS),
    preferredDistanceUnit: z.enum(DISTANCE_UNITS),
    // Dec 21: college athletes on a team or training toward tryouts. All optional.
    positionId: optionalChoice(positionIds),
    athleteStatus: optionalChoice(Object.keys(ATHLETE_STATUSES) as [string, ...string[]]),
    competitionLevel: optionalChoice(Object.keys(COMPETITION_LEVELS) as [string, ...string[]]),
    benchmarkSex: optionalChoice(Object.keys(BENCHMARK_SEXES) as [string, ...string[]]),
  })
  .strict()
  .refine(
    (v) => v.positionId === null || SPORT_POSITIONS.some((p) => p.id === v.positionId && p.sportId === v.primarySportId),
    { message: "Choose a position from your sport", path: ["positionId"] },
  )
  // "No sport, just training" has no team, level or benchmarks, so a switch to it clears them.
  .transform((v) =>
    v.primarySportId === TRAINING_ONLY_SPORT_ID ? { ...v, athleteStatus: null, competitionLevel: null, benchmarkSex: null } : v,
  );

export type UpsertProfileInput = z.infer<typeof upsertProfileSchema>;

/** Create account: a name and an email. Sign-in links replace passwords (ADR 0005). */
export const registerFormSchema = z
  .object({
    name: z.string().trim().min(1, "Enter your name").max(100),
    email: z.email("Enter a valid email address").max(254),
  })
  .strict();

export type RegisterFormInput = z.infer<typeof registerFormSchema>;

/** Sign in: the email to send a link to. */
export const signInFormSchema = z.object({ email: z.email("Enter a valid email address").max(254) }).strict();

/** Digits in the code that comes with every sign-in link. */
export const SIGN_IN_CODE_LENGTH = 6;

/** The code from the sign-in email; spaces and dashes from pasting are dropped. */
export const signInCodeSchema = z
  .string()
  .transform((s) => s.replace(/[\s-]/g, ""))
  .pipe(z.string().regex(/^\d{6}$/, "Enter the 6-digit code from your email"));

/** First screen after the first sign-in link: age and privacy confirmation. */
export const consentSchema = z
  .object({
    adultConfirmed: z.literal(true, { error: "You must be 18 or older to use Plyntiq" }),
    privacyPolicyVersion: z.literal(PRIVACY_POLICY_VERSION, { error: "Please accept the current privacy notice" }),
  })
  .strict();

export type ConsentInput = z.infer<typeof consentSchema>;

/** Collapses internal whitespace so "Back  squat" and "Back squat" are one name. */
const displayName = z
  .string()
  .transform((s) => s.trim().replace(/\s+/g, " "))
  .pipe(z.string().min(1, "Enter a name").max(80, "Use 80 characters or fewer"));

export const createExerciseSchema = z
  .object({
    name: displayName,
    category: z.enum(EXERCISE_CATEGORIES),
    isLowerBody: z.boolean(),
  })
  .strict();

export type CreateExerciseInput = z.infer<typeof createExerciseSchema>;

/**
 * A training date as the athlete entered it (ADR 0004): a real calendar day,
 * not after tomorrow in UTC (which covers every time zone's "today").
 */
export const trainingDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD")
  .refine((s) => {
    const d = new Date(`${s}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
  }, "Not a real date")
  .refine((s) => s >= "2000-01-01", "Date is too far in the past")
  .refine((s) => s <= new Date(Date.now() + 86_400_000).toISOString().slice(0, 10), "Date is in the future");

export const notesSchema = z.string().trim().max(2000, "Use 2000 characters or fewer");

/** Optional free text: empty strings become null. */
const optionalNotes = notesSchema.nullish().transform((s) => (s ? s : null));

/**
 * Names the athlete a phone saved a waiting workout for. The API refuses a
 * request whose session belongs to someone else (409 `wrong_account`), so a
 * change of account in another tab can't put a workout in the wrong log.
 */
export const ATHLETE_HEADER = "x-plyntiq-athlete";

export const MAX_SETS_PER_WORKOUT = 100;

export const workoutSetInputSchema = z
  .object({
    exerciseId: z.string().min(1).max(64),
    reps: z.number({ error: "Enter reps" }).int("Reps must be a whole number").min(1, "Reps must be 1–100").max(100, "Reps must be 1–100"),
    loadValue: z.number({ error: "Enter a load (0 for bodyweight)" }).min(0, "Load cannot be negative").max(2000, "Load is too high"),
    loadUnit: z.enum(WEIGHT_UNITS),
    rpe: z
      .number({ error: "RPE must be a number" })
      .min(1, "RPE must be 1–10")
      .max(10, "RPE must be 1–10")
      .multipleOf(0.5, "Use whole or half RPE values").nullish().transform((v) => v ?? null),
  })
  .strict();

const setsSchema = z
  .array(workoutSetInputSchema)
  .min(1, "Add at least one set")
  .max(MAX_SETS_PER_WORKOUT, `Use ${MAX_SETS_PER_WORKOUT} sets or fewer`);

export const createWorkoutSchema = z
  .object({
    /**
     * Made on the phone when a workout is finished, so sending it again after a
     * lost connection finds the saved workout instead of making a second one.
     */
    id: z.uuid().optional(),
    workoutDate: trainingDateSchema,
    notes: optionalNotes,
    sets: setsSchema,
  })
  .strict();

/** Sending `sets` replaces every set in the workout, in the given order. */
export const updateWorkoutSchema = z
  .object({
    workoutDate: trainingDateSchema.optional(),
    notes: optionalNotes.optional(),
    sets: setsSchema.optional(),
  })
  .strict()
  .refine((v) => Object.keys(v).length > 0, "Nothing to update");

export type WorkoutSetInput = z.infer<typeof workoutSetInputSchema>;
export type CreateWorkoutInput = z.infer<typeof createWorkoutSchema>;
export type UpdateWorkoutInput = z.infer<typeof updateWorkoutSchema>;

export const PAGE_SIZE_MAX = 100;

export const pageQuerySchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(PAGE_SIZE_MAX).default(20),
    cursor: z.string().max(512).optional(),
  })
  .strict();

export const MAX_DURATION_S = 24 * 3600;

const conditioningFields = {
  sessionDate: trainingDateSchema,
  type: z.enum(CONDITIONING_TYPES),
  /** Seconds; the web form parses "mm:ss" with `parseDuration`. */
  durationS: z.number({ error: "Enter a duration" }).gt(0, "Duration must be more than zero").max(MAX_DURATION_S, "Use 24 hours or less"),
  distanceValue: z.number({ error: "Enter a distance" }).gt(0, "Distance must be more than zero").max(1000, "Distance is too long").nullable(),
  distanceUnit: z.enum(DISTANCE_UNITS).nullable(),
  /** Session RPE on Foster's CR-10 scale (0 = rest, 10 = maximal). */
  sessionRpe: z.number({ error: "Choose a session RPE" }).min(0).max(10).multipleOf(0.5, "Use whole or half RPE values"),
  notes: optionalNotes,
};

/** Distance is optional, but a value and its unit come together. */
function distancePaired(v: { distanceValue?: number | null; distanceUnit?: string | null }) {
  return (v.distanceValue == null) === (v.distanceUnit == null);
}
const distanceIssue = { message: "Give both a distance and its unit, or neither", path: ["distanceUnit"] };

export const createConditioningSchema = z
  .object({
    ...conditioningFields,
    distanceValue: conditioningFields.distanceValue.optional().transform((v) => v ?? null),
    distanceUnit: conditioningFields.distanceUnit.optional().transform((v) => v ?? null),
  })
  .strict()
  .refine(distancePaired, distanceIssue);

export const updateConditioningSchema = z
  .object({
    sessionDate: conditioningFields.sessionDate.optional(),
    type: conditioningFields.type.optional(),
    durationS: conditioningFields.durationS.optional(),
    distanceValue: conditioningFields.distanceValue.optional(),
    distanceUnit: conditioningFields.distanceUnit.optional(),
    sessionRpe: conditioningFields.sessionRpe.optional(),
    notes: optionalNotes.optional(),
  })
  .strict()
  .refine((v) => Object.keys(v).length > 0, "Nothing to update")
  .refine((v) => ("distanceValue" in v) === ("distanceUnit" in v) && distancePaired(v), distanceIssue);

export type CreateConditioningInput = z.infer<typeof createConditioningSchema>;
export type UpdateConditioningInput = z.infer<typeof updateConditioningSchema>;

const keysOf = <T extends Record<string, string>>(o: T) => Object.keys(o) as [keyof T & string, ...(keyof T & string)[]];

/**
 * Field shapes only; `assessmentRules` checks the fields that depend on the
 * definition (unit, method, plausible range). PATCH merges the stored result
 * with the patch and re-validates the whole thing with `createAssessmentSchema`.
 */
const assessmentShape = z
  .object({
    definitionId: z.enum(ASSESSMENT_DEFINITIONS.map((d) => d.id) as [string, ...string[]]),
    assessedOn: trainingDateSchema,
    value: z.number({ error: "Enter a result" }).gt(0, "Value must be more than zero").max(1000),
    unit: z.string().max(8),
    method: z.enum(keysOf(ASSESSMENT_METHODS), { error: "Choose how it was measured" }),
    surface: z.enum(keysOf(ASSESSMENT_SURFACES)).nullish().transform((v) => v ?? null),
    footwear: z.enum(keysOf(ASSESSMENT_FOOTWEAR)).nullish().transform((v) => v ?? null),
    conditionsNote: z.string().trim().max(200, "Use 200 characters or fewer").nullish().transform((s) => (s ? s : null)),
    notes: optionalNotes,
    /** Required for, and only for, method plyntiq_camera: the frames the time was read from. */
    camera: cameraTimingSchema.optional(),
  })
  .strict();

export const createAssessmentSchema = assessmentShape.superRefine((v, ctx) => {
  if (v.method === "plyntiq_camera" && !v.camera) {
    ctx.addIssue({ code: "custom", path: ["method"], message: "Camera timing is done with the camera screen" });
  }
  if (v.camera && v.method !== "plyntiq_camera") {
    ctx.addIssue({ code: "custom", path: ["camera"], message: "Camera frames go only with camera timing" });
  }
  if (v.camera && v.method === "plyntiq_camera" && v.unit === "s" && Math.abs(v.value - cameraResult(v.camera)) > 0.0051) {
    ctx.addIssue({ code: "custom", path: ["value"], message: "The time must match the marked frames" });
  }
  const def = ASSESSMENT_DEFINITIONS.find((d) => d.id === v.definitionId);
  if (!def) return;
  if (!(def.units as readonly string[]).includes(v.unit)) {
    ctx.addIssue({ code: "custom", path: ["unit"], message: `Use ${def.units.join(" or ")}` });
    return;
  }
  if (!(def.methods as readonly string[]).includes(v.method)) {
    ctx.addIssue({ code: "custom", path: ["method"], message: `Not a ${def.name} method` });
  }
  const canonical = toAssessmentCanonical(v.value, v.unit as "s" | "cm" | "in");
  if (canonical < def.min || canonical > def.max) {
    ctx.addIssue({
      code: "custom",
      path: ["value"],
      message: `Expected ${def.min}–${def.max} ${def.units[0]}; check the value and unit`,
    });
  }
});

/** The definition cannot change; delete and re-log instead. */
export const updateAssessmentSchema = assessmentShape
  .omit({ definitionId: true, camera: true })
  .partial()
  .strict()
  .refine((v) => Object.keys(v).length > 0, "Nothing to update");

export type CreateAssessmentInput = z.infer<typeof createAssessmentSchema>;
export type UpdateAssessmentInput = z.infer<typeof updateAssessmentSchema>;

const shareScopeIds = Object.keys(SHARE_SCOPES) as [string, ...string[]];

const shareLabel = z
  .string()
  .transform((s) => s.trim().replace(/\s+/g, " "))
  .pipe(z.string().min(1, "Name who the link is for").max(60, "Use 60 characters or fewer"));

const shareScopes = z
  .array(z.enum(shareScopeIds))
  .min(1, "Choose at least one thing to share")
  .max(shareScopeIds.length)
  .refine((a) => new Set(a).size === a.length, "Each item once")
  .transform((a) => [...a].sort());

/**
 * A read-only coach share link. The athlete chooses what it shows and how
 * long it lasts, and can turn it off at any time.
 */
export const createShareLinkSchema = z
  .object({
    label: shareLabel,
    scopes: shareScopes,
    expiresInDays: z
      .number()
      .refine((n) => (SHARE_LINK_DAYS as readonly number[]).includes(n), `Choose ${SHARE_LINK_DAYS.join(", ")} days`),
  })
  .strict();

export const updateShareLinkSchema = z
  .object({ label: shareLabel.optional(), scopes: shareScopes.optional() })
  .strict()
  .refine((v) => Object.keys(v).length > 0, "Nothing to update");

export type CreateShareLinkInput = z.infer<typeof createShareLinkSchema>;
export type UpdateShareLinkInput = z.infer<typeof updateShareLinkSchema>;

/** 32 random bytes, base64url: 43 characters. */
export const shareTokenSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
