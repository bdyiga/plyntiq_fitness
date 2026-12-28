/**
 * Demo only: an in-browser stand-in for the Plyntiq API so the real React
 * screens can be clicked through without a server. Data lives in this
 * browser (localStorage) and is never sent anywhere. Validation reuses the
 * app's own shared schemas, so the forms behave as they do for real.
 */
import {
  APPROVED_BENCHMARKS,
  ASSESSMENT_DEFINITIONS,
  cameraPrecision,
  ATHLETIC_GOALS,
  EXERCISES,
  MAX_ACTIVE_SHARE_LINKS,
  SPORT_ASSESSMENTS,
  SPORT_POSITIONS,
  SPORTS,
  createAssessmentSchema,
  createConditioningSchema,
  createExerciseSchema,
  consentSchema,
  createShareLinkSchema,
  createWorkoutSchema,
  toAssessmentCanonical,
  toKg,
  toMeters,
  updateAssessmentSchema,
  updateConditioningSchema,
  updateShareLinkSchema,
  updateWorkoutSchema,
  upsertProfileSchema,
  type AssessmentResultDto,
  type AthleteProfileDto,
  type CameraFramesDto,
  type SharedViewDto,
  type ConditioningSessionDto,
  type ExerciseDto,
  type ShareLinkDto,
  type WorkoutDto,
} from "@plyntiq/shared";
import type { z } from "zod";
import { forgetAthlete } from "../src/lib/device-store";

interface DemoUser {
  id: string;
  name: string;
  email: string;
  /** Confirmed 18+ and the privacy notice (the first screen after the first sign-in link). */
  consented: boolean;
  createdAt: string;
  profile: AthleteProfileDto | null;
  exercises: ExerciseDto[];
  workouts: WorkoutDto[];
  conditioning: ConditioningSessionDto[];
  assessments: AssessmentResultDto[];
  /** Frames of camera-timed results, by result ID (missing in demo data saved before camera timing). */
  cameraFrames?: Record<string, CameraFramesDto>;
  shares: (ShareLinkDto & { token: string })[];
}

interface Store {
  users: DemoUser[];
  sessionUserId: string | null;
  lastShareToken: string | null;
  /** A sign-in link "emailed" but not opened yet; the demo bar opens it. */
  pendingLink: { email: string; name: string } | null;
  /** An account deletion link "emailed" but not opened yet. */
  pendingDelete: boolean;
}

const KEY = "plyntiq-demo-v4";
const listeners = new Set<() => void>();
let store: Store = load();

function load(): Store {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return JSON.parse(raw) as Store;
  } catch {
    /* storage unavailable: start fresh */
  }
  return { users: [], sessionUserId: null, lastShareToken: null, pendingLink: null, pendingDelete: false };
}

function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(store));
  } catch {
    /* demo still works in memory */
  }
  listeners.forEach((l) => l());
}

export function onChange(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}
export const demoState = () => store;

export function resetDemo() {
  store.users.forEach((u) => forgetAthlete(u.id));
  store = { users: [], sessionUserId: null, lastShareToken: null, pendingLink: null, pendingDelete: false };
  save();
}

/** Opens the sign-in link the demo pretended to email. Returns where the app would land. */
export function openPendingLink(): string {
  const link = store.pendingLink;
  if (!link) return "/login";
  let u = store.users.find((x) => x.email.toLowerCase() === link.email.toLowerCase());
  const isNew = !u;
  if (!u) u = newUser(link.name, link.email);
  store.sessionUserId = u.id;
  store.pendingLink = null;
  save();
  return isNew ? "/welcome" : "/dashboard";
}

/** Opens the deletion link the demo pretended to email. */
export function openPendingDelete() {
  const u = me();
  if (u) {
    store.users = store.users.filter((x) => x.id !== u.id);
    forgetAthlete(u.id);
  }
  store.sessionUserId = null;
  store.pendingDelete = false;
  save();
}

const id = () => crypto.randomUUID();
const now = () => new Date().toISOString();
const me = () => store.users.find((u) => u.id === store.sessionUserId) ?? null;

function token() {
  const b = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/* ---------- sample athlete ---------- */

function daysAgo(n: number) {
  const d = new Date(Date.now() - n * 86_400_000);
  const p = (x: number) => String(x).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** A drawn stand-in for a video frame: a runner at `at` (0 to 1) across the picture, labelled as a drawing. */
function drawnFrame(at: number): string {
  const c = document.createElement("canvas");
  c.width = 320;
  c.height = 240;
  const g = c.getContext("2d");
  if (!g) return "";
  g.fillStyle = "#34485b";
  g.fillRect(0, 0, 320, 240);
  g.strokeStyle = "#a9c5d6";
  g.lineWidth = 2;
  g.strokeRect(-2, 190, 324, 60);
  g.fillStyle = "#eadfc4";
  g.fillRect(320 * at - 1, 40, 3, 150);
  g.strokeStyle = "#f5f1e8";
  g.lineWidth = 11;
  g.lineCap = g.lineJoin = "round";
  g.translate(320 * at - 62, 76);
  g.scale(2.6, 2.6);
  g.lineWidth = 4.6;
  g.stroke(new Path2D("M23 13L18 27M22 15l8 5 5-5M22 15l-8 4-3 6M18 27l10 4-2 10M18 27l-6 9-10 1"));
  g.fillStyle = "#f5f1e8";
  g.beginPath();
  g.arc(25, 6.5, 4.6, 0, Math.PI * 2);
  g.fill();
  g.resetTransform();
  g.font = "600 14px sans-serif";
  g.fillText("Drawn sample frame", 12, 24);
  return c.toDataURL("image/jpeg", 0.8);
}

export function signInSampleAthlete() {
  let u = store.users.find((x) => x.email === "jordan@example.com");
  if (!u) {
    u = newUser("Jordan Sample", "jordan@example.com");
    u.consented = true;
    u.profile = {
      primarySportId: "rugby_union",
      primaryGoalId: "acceleration",
      preferredWeightUnit: "kg",
      preferredDistanceUnit: "m",
      positionId: "rugby_union.back_three",
      athleteStatus: "on_team",
      competitionLevel: "club",
      benchmarkSex: "male",
      onboardingCompletedAt: now(),
      updatedAt: now(),
    };
    // Twelve weeks: a steady squat build with one easy week, a few missed sessions, and tests along the way.
    const set = (exerciseId: string, reps: number, loadValue: number, rpe: number | null = null) => ({ exerciseId, reps, loadValue, loadUnit: "kg" as const, rpe });
    [92.5, 95, 95, 97.5, 100, 100, 92.5, 100, 102.5, 105, 105, 107.5].forEach((kg, i) => {
      const w = (11 - i) * 7;
      addWorkout(u!, { workoutDate: daysAgo(w + 1), notes: null, sets: [set("back_squat", 5, kg, 7), set("back_squat", 5, kg, 8), set("romanian_deadlift", 8, 70 + i)] });
      if (![2, 6, 9].includes(i)) addWorkout(u!, { workoutDate: daysAgo(w + 4), notes: null, sets: [set("front_squat", 4, kg * 0.8), set("walking_lunge", 10, 30), set("box_jump", 5, 0)] });
      if (![4, 8].includes(i))
        addConditioning(u!, { sessionDate: daysAgo(w + 5), type: i % 2 ? "intervals" : "run", durationS: (24 + i) * 60, distanceValue: null, distanceUnit: null, sessionRpe: i % 2 ? 7 : 5, notes: null });
    });
    const sprint = (days: number, value: number, method: "timing_gates" | "hand_timed" | "plyntiq_camera") =>
      addAssessment(u!, {
        definitionId: "sprint_20m", assessedOn: daysAgo(days), value, unit: "s", method, surface: "grass", footwear: "boots", conditionsNote: null, notes: null,
        ...(method === "plyntiq_camera" ? { camera: { fps: 240, slowMotion: 1, startS: 1, finishS: 1 + value, startFrame: drawnFrame(0.2), finishFrame: drawnFrame(0.75), videoSha256: "0".repeat(64) } } : {}),
      });
    // Two tests from before the 12 weeks, so the score starts partway through the graph.
    sprint(93, 3.3, "timing_gates");
    sprint(79, 3.27, "timing_gates");
    sprint(58, 3.24, "timing_gates");
    sprint(37, 3.2, "timing_gates");
    sprint(23, 3.18, "hand_timed");
    sprint(9, 3.17, "plyntiq_camera");
    sprint(2, 3.14, "timing_gates");
    [[93, 35], [79, 35.5], [65, 36], [51, 36.5], [23, 37.5], [2, 38.5]].forEach(([d, cm]) =>
      addAssessment(u!, { definitionId: "vertical_jump", assessedOn: daysAgo(d!), value: cm!, unit: "cm", method: "jump_mat", surface: null, footwear: null, conditionsNote: null, notes: null }),
    );
  }
  store.sessionUserId = u.id;
  save();
}

/* ---------- record helpers ---------- */

function newUser(name: string, email: string): DemoUser {
  const u: DemoUser = { id: id(), name, email, consented: false, createdAt: now(), profile: null, exercises: [], workouts: [], conditioning: [], assessments: [], shares: [] };
  store.users.push(u);
  return u;
}

const allExercises = (u: DemoUser): ExerciseDto[] => [
  ...EXERCISES.map((e) => ({ id: e.id, name: e.name, category: e.category, isLowerBody: e.isLowerBody, isCustom: false })),
  ...u.exercises,
];

function buildSets(u: DemoUser, sets: z.infer<typeof createWorkoutSchema>["sets"]) {
  const ex = allExercises(u);
  return sets.map((s, setIndex) => {
    const e = ex.find((x) => x.id === s.exerciseId);
    if (!e) throw new Invalid([{ path: `sets.${setIndex}.exerciseId`, message: "Unknown exercise" }]);
    return { id: id(), exerciseId: s.exerciseId, exerciseName: e.name, setIndex, reps: s.reps, loadValue: s.loadValue, loadUnit: s.loadUnit, loadKg: toKg(s.loadValue, s.loadUnit), rpe: s.rpe };
  });
}

function addWorkout(u: DemoUser, input: z.infer<typeof createWorkoutSchema>) {
  const w: WorkoutDto = { id: input.id ?? id(), workoutDate: input.workoutDate, notes: input.notes, sets: buildSets(u, input.sets), createdAt: now(), updatedAt: now() };
  u.workouts.push(w);
  return w;
}

function addConditioning(u: DemoUser, input: z.infer<typeof createConditioningSchema>) {
  const s: ConditioningSessionDto = {
    id: id(), ...input,
    distanceM: input.distanceValue != null && input.distanceUnit ? toMeters(input.distanceValue, input.distanceUnit) : null,
    createdAt: now(), updatedAt: now(),
  } as ConditioningSessionDto;
  u.conditioning.push(s);
  return s;
}

function addAssessment(u: DemoUser, input: z.infer<typeof createAssessmentSchema>) {
  const { camera, ...fields } = input;
  const r = {
    id: id(), ...fields,
    valueCanonical: toAssessmentCanonical(fields.value, fields.unit as "s" | "cm" | "in"),
    camera: null,
    createdAt: now(), updatedAt: now(),
  } as AssessmentResultDto;
  if (camera) {
    const { startFrame, finishFrame, ...rest } = camera;
    r.camera = { ...rest, precisionS: cameraPrecision(camera.fps, camera.slowMotion) };
    u.cameraFrames = { ...u.cameraFrames, [r.id]: { ...r.camera, startFrame, finishFrame } };
  }
  u.assessments.push(r);
  return r;
}

/* ---------- http plumbing ---------- */

class Invalid extends Error {
  constructor(readonly issues: { path: string; message: string }[]) {
    super("Request validation failed");
  }
}

const json = (body: unknown, status = 200) =>
  new Response(status === 204 ? null : JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const err = (status: number, code: string, message: string) => json({ error: { code, message } }, status);

function parse<S extends z.ZodType>(schema: S, body: unknown): z.infer<S> {
  const r = schema.safeParse(body);
  if (!r.success) throw new Invalid(r.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })));
  return r.data;
}

const byDateDesc = <T extends { createdAt: string }>(key: keyof T) => (a: T, b: T) =>
  String(b[key]).localeCompare(String(a[key])) || b.createdAt.localeCompare(a.createdAt);

function page<T>(items: T[], url: URL) {
  const limit = Math.min(Number(url.searchParams.get("limit") ?? 20) || 20, 100);
  const start = Number(url.searchParams.get("cursor") ?? 0) || 0;
  const slice = items.slice(start, start + limit);
  return { items: slice, nextCursor: start + limit < items.length ? String(start + limit) : null };
}

/* ---------- auth (stands in for Better Auth) ---------- */

type AuthResult = Promise<{ data: unknown; error: { message: string; status: number } | null }>;
const ok = async (data: unknown = {}) => ({ data, error: null });
const fail = async (message: string, status = 400) => ({ data: null, error: { message, status } });

export const demoAuth = {
  signIn: {
    // Nothing is emailed in the demo: the demo bar offers to open the link instead.
    magicLink: async (b: { email: string; name?: string }): AuthResult => {
      store.pendingLink = { email: b.email, name: b.name ?? b.email.split("@")[0]! };
      save();
      return ok({ status: true });
    },
    // No email, so no real code: any six digits sign in as whoever asked last.
    emailOtp: async (b: { email: string; otp: string; name?: string }): AuthResult => {
      if (store.pendingLink?.email !== b.email) return fail("Invalid OTP");
      openPendingLink();
      return ok();
    },
  },
  signOut: async (): AuthResult => {
    store.sessionUserId = null;
    save();
    return ok();
  },
  deleteUser: async (): AuthResult => {
    if (!me()) return fail("Sign in to continue", 401);
    store.pendingDelete = true;
    save();
    return ok({ success: true, message: "Verification email sent" });
  },
};


/* ---------- routes ---------- */

async function route(method: string, url: URL, body: unknown): Promise<Response> {
  const p = url.pathname.replace(/^.*?\/api/, "");
  const seg = p.split("/").filter(Boolean);

  // Public routes
  if (method === "GET" && p === "/health") return json({ status: "ok" });
  if (method === "GET" && p === "/catalog/sports") return json({ sports: SPORTS.map(({ id, name }) => ({ id, name })) });
  if (method === "GET" && p === "/catalog/goals") return json({ goals: ATHLETIC_GOALS });
  if (method === "GET" && seg[0] === "catalog" && seg[3] === "tests") {
    const sportId = seg[2] as keyof typeof SPORT_ASSESSMENTS;
    if (!SPORT_ASSESSMENTS[sportId]) return err(404, "not_found", "Sport not found");
    return json({
      sportId,
      assessments: SPORT_ASSESSMENTS[sportId],
      positions: SPORT_POSITIONS.filter((x) => x.sportId === sportId).map(({ id, name, group }) => ({ id, name, group })),
      // The same reviewed benchmarks the real app seeds (migration 0008).
      benchmarks: APPROVED_BENCHMARKS.filter((b) => b.sportId === sportId).map(({ sportId: _s, ...b }) => b),
    });
  }
  if (method === "GET" && seg[0] === "share" && seg[1]) {
    for (const u of store.users) {
      const s = u.shares.find((x) => x.token === seg[1] && x.expiresAt > now());
      if (!s) continue;
      s.viewCount += 1;
      s.lastViewedAt = now();
      save();
      const has = (k: string) => (s.scopes as string[]).includes(k);
      return json({
        athleteName: u.name,
        label: s.label,
        scopes: s.scopes,
        expiresAt: s.expiresAt,
        profile: has("profile") && u.profile
          ? { primarySportId: u.profile.primarySportId, primaryGoalId: u.profile.primaryGoalId, positionId: u.profile.positionId, athleteStatus: u.profile.athleteStatus, competitionLevel: u.profile.competitionLevel, benchmarkSex: u.profile.benchmarkSex ?? null }
          : null,
        workouts: has("workouts")
          ? [...u.workouts].sort(byDateDesc("workoutDate")).slice(0, 50).map((w) => ({ workoutDate: w.workoutDate, sets: w.sets.map(({ exerciseName, reps, loadValue, loadUnit, loadKg, rpe }) => ({ exerciseName, reps, loadValue, loadUnit, loadKg, rpe })) }))
          : null,
        conditioning: has("conditioning")
          ? [...u.conditioning].sort(byDateDesc("sessionDate")).slice(0, 100).map(({ sessionDate, type, durationS, distanceValue, distanceUnit, sessionRpe }) => ({ sessionDate, type, durationS, distanceValue, distanceUnit, sessionRpe }))
          : null,
        assessments: has("assessments")
          ? [...u.assessments].sort(byDateDesc("assessedOn")).slice(0, 100).map(({ definitionId, assessedOn, value, unit, valueCanonical, method, surface, footwear, camera }) => ({ definitionId, assessedOn, value, unit, valueCanonical, method, surface, footwear, camera: camera ? { fps: camera.fps, slowMotion: camera.slowMotion, precisionS: camera.precisionS } : null }))
          : null,
        cameraProof: has("camera_proof")
          ? [...u.assessments].filter((a) => u.cameraFrames?.[a.id]).sort(byDateDesc("assessedOn")).slice(0, 5).map((a) => {
              const f = u.cameraFrames![a.id]!;
              return { assessedOn: a.assessedOn, value: a.value, fps: f.fps, slowMotion: f.slowMotion, precisionS: f.precisionS, startS: f.startS, finishS: f.finishS, startFrame: f.startFrame, finishFrame: f.finishFrame };
            })
          : null,
      } satisfies SharedViewDto);
    }
    return err(404, "not_found", "Share link not found");
  }

  const u = me();
  if (!u) return err(401, "unauthenticated", "Sign in to continue");

  // Me and profile
  if (p === "/me" && method === "GET")
    return json({ user: { id: u.id, name: u.name, email: u.email, emailVerified: true, createdAt: u.createdAt, consentRequired: !u.consented }, profile: u.profile });
  if (p === "/me/consent" && method === "POST") {
    parse(consentSchema, body);
    u.consented = true;
    save();
    return json({ consentRequired: false });
  }
  if (!u.consented && p !== "/me/export") return err(403, "consent_required", "Confirm your age and the privacy notice first");
  if (p === "/me/profile" && method === "PUT") {
    const input = parse(upsertProfileSchema, body);
    u.profile = { ...input, onboardingCompletedAt: u.profile?.onboardingCompletedAt ?? now(), updatedAt: now() } as AthleteProfileDto;
    save();
    return json({ profile: u.profile });
  }
  if (p === "/me/export") {
    const { id: userId, name, email, consented, createdAt, profile, exercises, shares } = u;
    return json({
      exportFormatVersion: 4,
      exportedAt: now(),
      account: { id: userId, name, email, emailVerified: true, adultConfirmed: consented, createdAt },
      athleteProfile: profile,
      customExercises: exercises,
      shareLinks: shares.map(({ token: _t, ...s }) => s),
      teamMemberships: [],
      pagedSections: { workouts: "/api/workouts", conditioning: "/api/conditioning", assessmentResults: "/api/assessments" },
    });
  }

  // Coach share links
  if (seg[0] === "me" && seg[1] === "shares") {
    const live = () => u.shares.filter((s) => s.expiresAt > now());
    if (!seg[2] && method === "GET") return json({ shares: live().map(({ token: _t, ...s }) => s) });
    if (!seg[2] && method === "POST") {
      const input = parse(createShareLinkSchema, body);
      u.shares = live();
      if (u.shares.length >= MAX_ACTIVE_SHARE_LINKS) throw new Invalid([{ path: "", message: `You can have ${MAX_ACTIVE_SHARE_LINKS} share links at once. Turn one off first.` }]);
      const t = token();
      const s = { id: id(), token: t, label: input.label, scopes: input.scopes as ShareLinkDto["scopes"], createdAt: now(), expiresAt: new Date(Date.now() + input.expiresInDays * 86_400_000).toISOString(), lastViewedAt: null, viewCount: 0 };
      u.shares.push(s);
      store.lastShareToken = t;
      save();
      const { token: _t, ...share } = s;
      return json({ share, path: `/share/${t}` }, 201);
    }
    const s = u.shares.find((x) => x.id === seg[2]);
    if (!s) return err(404, "not_found", "Share link not found");
    if (method === "PATCH") {
      Object.assign(s, parse(updateShareLinkSchema, body));
      save();
      const { token: _t, ...share } = s;
      return json({ share });
    }
    if (method === "DELETE") {
      u.shares = u.shares.filter((x) => x !== s);
      if (store.lastShareToken === s.token) store.lastShareToken = null;
      save();
      return json(null, 204);
    }
  }

  // Exercises
  if (seg[0] === "exercises") {
    if (!seg[1] && method === "GET") return json({ exercises: allExercises(u).filter((e) => !("archived" in e)) });
    if (!seg[1] && method === "POST") {
      const input = parse(createExerciseSchema, body);
      if (allExercises(u).some((e) => e.name.toLowerCase() === input.name.toLowerCase())) return err(409, "conflict", "You already have an exercise with that name");
      const e = { id: id(), ...input, isCustom: true };
      u.exercises.push(e);
      save();
      return json({ exercise: e }, 201);
    }
    if (seg[1] && method === "DELETE") {
      const before = u.exercises.length;
      u.exercises = u.exercises.filter((e) => e.id !== seg[1]);
      save();
      return before === u.exercises.length ? err(404, "not_found", "Exercise not found") : json({ result: "deleted" });
    }
  }

  // Workouts
  if (seg[0] === "workouts") {
    if (!seg[1] && method === "GET") return json(page([...u.workouts].sort(byDateDesc("workoutDate")), url));
    if (!seg[1] && method === "POST") {
      const input = parse(createWorkoutSchema, body);
      const saved = u.workouts.find((x) => x.id === input.id);
      if (saved) return json({ workout: saved });
      const w = addWorkout(u, input);
      save();
      return json({ workout: w }, 201);
    }
    const w = u.workouts.find((x) => x.id === seg[1]);
    if (!w) return err(404, "not_found", "Workout not found");
    if (method === "GET") return json({ workout: w });
    if (method === "PATCH") {
      const input = parse(updateWorkoutSchema, body);
      if (input.workoutDate) w.workoutDate = input.workoutDate;
      if (input.notes !== undefined) w.notes = input.notes;
      if (input.sets) w.sets = buildSets(u, input.sets);
      w.updatedAt = now();
      save();
      return json({ workout: w });
    }
    if (method === "DELETE") {
      u.workouts = u.workouts.filter((x) => x !== w);
      save();
      return json(null, 204);
    }
  }

  // Conditioning
  if (seg[0] === "conditioning") {
    if (!seg[1] && method === "GET") return json(page([...u.conditioning].sort(byDateDesc("sessionDate")), url));
    if (!seg[1] && method === "POST") {
      const s = addConditioning(u, parse(createConditioningSchema, body));
      save();
      return json({ session: s }, 201);
    }
    const s = u.conditioning.find((x) => x.id === seg[1]);
    if (!s) return err(404, "not_found", "Session not found");
    if (method === "GET") return json({ session: s });
    if (method === "PATCH") {
      Object.assign(s, parse(updateConditioningSchema, body), { updatedAt: now() });
      s.distanceM = s.distanceValue != null && s.distanceUnit ? toMeters(s.distanceValue, s.distanceUnit) : null;
      save();
      return json({ session: s });
    }
    if (method === "DELETE") {
      u.conditioning = u.conditioning.filter((x) => x !== s);
      save();
      return json(null, 204);
    }
  }

  // Assessments
  if (seg[0] === "assessments") {
    if (seg[1] === "definitions") {
      return json({
        definitions: ASSESSMENT_DEFINITIONS.map((d) => ({ id: d.id, name: d.name, quality: d.quality, canonicalUnit: d.units[0], units: d.units, betterDirection: d.betterDirection, allowedMethods: d.methods })),
      });
    }
    if (!seg[1] && method === "GET") {
      const def = url.searchParams.get("definitionId");
      return json(page([...u.assessments].filter((a) => !def || a.definitionId === def).sort(byDateDesc("assessedOn")).map((a) => ({ ...a, camera: a.camera ?? null })), url));
    }
    if (!seg[1] && method === "POST") {
      const r = addAssessment(u, parse(createAssessmentSchema, body));
      save();
      return json({ result: r }, 201);
    }
    const r = u.assessments.find((x) => x.id === seg[1]);
    if (!r) return err(404, "not_found", "Assessment result not found");
    if (seg[2] === "camera" && method === "GET") {
      const frames = u.cameraFrames?.[r.id];
      return frames ? json({ camera: frames }) : err(404, "not_found", "Assessment result not found");
    }
    if (method === "GET") return json({ result: { ...r, camera: r.camera ?? null } });
    if (method === "PATCH" && r.camera) {
      const patch = parse(updateAssessmentSchema, body);
      const locked = (["value", "unit", "method", "assessedOn"] as const).filter((k) => k in patch && patch[k] !== r[k]);
      if (locked.length) throw new Invalid(locked.map((k) => ({ path: k, message: "Camera-timed results keep their time and date." })));
      Object.assign(r, patch, { updatedAt: now() });
      save();
      return json({ result: r });
    }
    if (method === "PATCH") {
      const patch = parse(updateAssessmentSchema, body);
      const merged = parse(createAssessmentSchema, { ...r, ...patch, id: undefined, createdAt: undefined, updatedAt: undefined, valueCanonical: undefined, camera: undefined });
      Object.assign(r, merged, { valueCanonical: toAssessmentCanonical(merged.value, merged.unit as "s" | "cm" | "in"), updatedAt: now() });
      save();
      return json({ result: r });
    }
    if (method === "DELETE") {
      u.assessments = u.assessments.filter((x) => x !== r);
      if (u.cameraFrames) delete u.cameraFrames[r.id];
      save();
      return json(null, 204);
    }
  }

  return err(404, "not_found", "Route not found");
}

/** Replace fetch for /api/* calls; everything else goes through untouched. */
export function installMockFetch() {
  const real = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const raw = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const url = new URL(raw, "https://demo.plyntiq.invalid");
    if (!url.pathname.includes("/api/")) return real(input, init);
    const method = (init?.method ?? "GET").toUpperCase();
    let body: unknown;
    try {
      body = init?.body ? JSON.parse(String(init.body)) : undefined;
    } catch {
      return err(400, "validation_failed", "Body must be valid JSON");
    }
    await new Promise((r) => setTimeout(r, 120)); // feel like a network call
    try {
      return await route(method, url, body);
    } catch (e) {
      if (e instanceof Invalid) return json({ error: { code: "validation_failed", message: e.message, issues: e.issues } }, 400);
      console.error(e);
      return err(500, "internal_error", "Something went wrong");
    }
  };
}
