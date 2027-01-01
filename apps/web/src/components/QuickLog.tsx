import {
  createAssessmentSchema,
  createConditioningSchema,
  createWorkoutSchema,
  CONDITIONING_TYPES,
  heightUnitFor,
  fromCm,
  type AssessmentMethod,
  type ConditioningType,
  type WeightUnit,
} from "@plyntiq/shared";
import { estimateOneRepMax } from "@plyntiq/analytics";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { api, queryKeys } from "../lib/api";
import { issuesByPath, localToday } from "../lib/format";
import { formatValue, type TrainingData } from "../lib/metrics";
import { CONDITIONING_TYPE_LABELS } from "../pages/ConditioningFormPage";
import { Button, FormError, Segmented, SelectField } from "./ui";

export type QuickKind = "lift" | "sprint" | "jump" | "conditioning";

/** Passed to the dashboard after a quick save, so it can confirm it and offer Undo. */
interface Logged {
  kind: QuickKind;
  id: string;
  /** Readiness before saving, when there was a score. */
  before: number | null;
}

export const QUICK_LOGS: Record<QuickKind, { title: string; full: string; fullLabel: string }> = {
  lift: { title: "Lift", full: "/workouts/new", fullLabel: "Log a whole workout" },
  sprint: { title: "Sprint", full: "/assessments/new", fullLabel: "Add surface, footwear or notes" },
  jump: { title: "Jump", full: "/assessments/new?test=vertical_jump", fullLabel: "Add surface, footwear or notes" },
  conditioning: { title: "Conditioning", full: "/conditioning/new", fullLabel: "Add distance or notes" },
};

const SPRINT_METHODS = [
  { id: "timing_gates", label: "Gates" },
  { id: "hand_timed", label: "By hand" },
  { id: "video_app", label: "Video app" },
] as const;
const JUMP_METHODS = [
  { id: "jump_mat", label: "Mat" },
  { id: "wall_reach", label: "Wall" },
  { id: "force_plate", label: "Plate" },
  { id: "video_app", label: "Video app" },
] as const;

interface Draft {
  exerciseId: string;
  load: number;
  reps: number;
  sets: number;
  seconds: number;
  height: number;
  method: AssessmentMethod | null;
  type: ConditioningType;
  minutes: number;
  effort: number;
}

const newest = <T,>(items: readonly T[], date: (t: T) => string) => items.reduce<T | null>((a, b) => (!a || date(b) >= date(a) ? b : a), null);

/** Starts from what the athlete logged last, so most entries are a tap or two. */
function startFrom(kind: QuickKind, data: TrainingData | undefined, unit: WeightUnit): Draft {
  const lastSet = newest(data?.workouts ?? [], (w) => w.workoutDate)?.sets.at(0);
  const tests = (id: string) => (data?.assessments ?? []).filter((a) => a.definitionId === id);
  const sprint = newest(tests("sprint_20m"), (a) => a.assessedOn);
  const jump = newest(tests("vertical_jump"), (a) => a.assessedOn);
  const session = newest(data?.conditioning ?? [], (c) => c.sessionDate);
  const heightUnit = heightUnitFor(unit);
  // Camera times come only from the camera screen, so they never set the method here.
  const typedMethod = newest(tests(kind === "jump" ? "vertical_jump" : "sprint_20m").filter((a) => a.method !== "plyntiq_camera"), (a) => a.assessedOn)?.method ?? null;
  const offered = (kind === "jump" ? JUMP_METHODS : SPRINT_METHODS).some((m) => m.id === typedMethod);
  return {
    exerciseId: lastSet?.exerciseId ?? "back_squat",
    load: lastSet && lastSet.loadUnit === unit ? lastSet.loadValue : unit === "kg" ? 60 : 135,
    reps: lastSet?.reps ?? 5,
    sets: 1,
    seconds: sprint?.value ?? 3.3,
    height: jump ? Math.round(fromCm(jump.valueCanonical, heightUnit) * 2) / 2 : heightUnit === "cm" ? 45 : 18,
    method: offered ? typedMethod : null,
    type: session?.type ?? "run",
    minutes: session ? Math.min(120, Math.max(1, Math.round(session.durationS / 60))) : 30,
    effort: session?.sessionRpe ?? 5,
  };
}

/** One-screen logging with big controls. Everything saves through the same schemas and endpoints as the full forms. */
export function QuickLog({ kind, data, unit, before, onClose }: { kind: QuickKind; data: TrainingData | undefined; unit: WeightUnit; before: number | null; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [v, setV] = useState(() => startFrom(kind, data, unit));
  const [error, setError] = useState<string | null>(null);
  const set = <K extends keyof Draft>(k: K, value: Draft[K]) => setV((d) => ({ ...d, [k]: value }));
  const heightUnit = heightUnitFor(unit);
  const info = QUICK_LOGS[kind];

  useEffect(() => {
    const el = dialog.current;
    if (!el || el.open) return;
    if (typeof el.showModal === "function") el.showModal();
    else el.setAttribute("open", "");
  }, []);

  const save = useMutation({
    mutationFn: async (): Promise<string> => {
      const today = localToday();
      if (kind === "lift") {
        const one = { exerciseId: v.exerciseId, reps: v.reps, loadValue: v.load, loadUnit: unit, rpe: null };
        return (await api.createWorkout(check(createWorkoutSchema.safeParse({ workoutDate: today, notes: null, sets: Array.from({ length: v.sets }, () => one) })))).id;
      }
      if (kind === "conditioning")
        return (await api.createConditioning(check(createConditioningSchema.safeParse({ sessionDate: today, type: v.type, durationS: v.minutes * 60, sessionRpe: v.effort, notes: null })))).id;
      const sprint = kind === "sprint";
      return (
        await api.createAssessment(
          check(createAssessmentSchema.safeParse({ definitionId: sprint ? "sprint_20m" : "vertical_jump", assessedOn: today, value: sprint ? v.seconds : v.height, unit: sprint ? "s" : heightUnit, method: v.method ?? undefined, notes: null })),
        )
      ).id;
    },
    onSuccess: async (id) => {
      await refreshLogs(queryClient);
      navigate("/dashboard", { state: { logged: { kind, id, before } satisfies Logged } });
    },
    onError: (e) => setError(e.message),
  });

  const max = kind === "lift" ? estimateOneRepMax(v.load, v.reps) : null;
  const exercises = data?.exercises ?? [];

  return (
    <dialog ref={dialog} aria-labelledby="quick-title" className="sheet" onClose={onClose} onClick={(e) => e.target === dialog.current && dialog.current?.close()}>
      <div className="grid gap-4 px-5 pb-[calc(24px+env(safe-area-inset-bottom))] pt-5">
        <div className="flex items-center justify-between">
          <h2 id="quick-title" className="text-xl font-extrabold tracking-tight">{info.title}</h2>
          <button type="button" onClick={onClose} className="min-h-11 text-[15px] font-bold text-accent">Cancel</button>
        </div>
        <FormError message={error} />

        {kind === "lift" && (
          <>
            {exercises.length > 0 && (
              <SelectField label="Exercise" name="quick-exercise" value={v.exerciseId} onChange={(e) => set("exerciseId", e.target.value)}>
                {exercises.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
              </SelectField>
            )}
            <Stepper label="Weight" unit={unit} value={v.load} onChange={(n) => set("load", n)} step={unit === "kg" ? 2.5 : 5} min={0} max={unit === "kg" ? 300 : 660} decimals={1} />
            <div className="grid grid-cols-2 gap-3">
              {/* Each in its own box, so Reps "+" and Sets "−" never sit side by side. */}
              <div className="rounded-2xl bg-bg p-2.5"><Stepper compact label="Reps" value={v.reps} onChange={(n) => set("reps", n)} step={1} min={1} max={30} /></div>
              <div className="rounded-2xl bg-bg p-2.5"><Stepper compact label="Sets" value={v.sets} onChange={(n) => set("sets", n)} step={1} min={1} max={10} /></div>
            </div>
            {max !== null && <Live label="Estimated max" value={`${formatValue(max, 1)} ${unit}`} />}
          </>
        )}
        {kind === "sprint" && (
          <>
            <Stepper label="20 m time" unit="s" value={v.seconds} onChange={(n) => set("seconds", n)} step={0.01} min={2.3} max={5} decimals={2} />
            <Segmented<AssessmentMethod> wide label="How was it timed?" options={SPRINT_METHODS} value={v.method} onChange={(m) => set("method", m)} />
          </>
        )}
        {kind === "jump" && (
          <>
            <Stepper label="Vertical jump" unit={heightUnit} value={v.height} onChange={(n) => set("height", n)} step={0.5} min={heightUnit === "cm" ? 10 : 4} max={heightUnit === "cm" ? 110 : 44} decimals={1} />
            <Segmented<AssessmentMethod> wide label="How was it measured?" options={JUMP_METHODS} value={v.method} onChange={(m) => set("method", m)} />
          </>
        )}
        {kind === "conditioning" && (
          <>
            <Segmented<ConditioningType> wide label="Type" options={CONDITIONING_TYPES.map((t) => ({ id: t, label: t === "sprint" ? "Sprints" : CONDITIONING_TYPE_LABELS[t] }))} value={v.type} onChange={(t) => set("type", t)} />
            <Stepper label="Minutes" value={v.minutes} onChange={(n) => set("minutes", n)} step={1} min={1} max={120} />
            <Stepper label="Effort, 0 to 10" value={v.effort} onChange={(n) => set("effort", n)} step={1} min={0} max={10} />
            <Live label="Load" value={formatValue(v.minutes * v.effort, 0)} />
          </>
        )}

        <Button onClick={() => save.mutate()} disabled={save.isPending}>{save.isPending ? "Saving…" : "Save"}</Button>
        <Link to={info.full} className="-my-1 inline-flex min-h-11 items-center justify-center text-sm font-bold text-accent">{info.fullLabel}</Link>
      </div>
    </dialog>
  );
}

function check<T>(r: { success: true; data: T } | { success: false; error: { issues: readonly { path: readonly PropertyKey[]; message: string }[] } }): T {
  if (r.success) return r.data;
  throw new Error(Object.values(issuesByPath(r.error.issues))[0] ?? "Please check the details.");
}

const refreshLogs = (qc: ReturnType<typeof useQueryClient>) =>
  Promise.all([queryKeys.workouts, queryKeys.assessments, queryKeys.conditioning].map((queryKey) => qc.invalidateQueries({ queryKey })));

function Live({ label, value }: { label: string; value: string }) {
  return (
    <p className="flex items-center justify-between gap-3 rounded-2xl bg-bg px-3.5 py-3 font-bold">
      {label}
      <output className="tabular text-[22px] font-extrabold tracking-tight">{value}</output>
    </p>
  );
}

/** A big number with minus and plus, and a slider for bigger moves. */
function Stepper({ label, unit, value, onChange, step, min, max, decimals = 0, compact = false }: { label: string; unit?: string; value: number; onChange: (n: number) => void; step: number; min: number; max: number; decimals?: number; compact?: boolean }) {
  const move = (by: number) => onChange(Number(Math.min(max, Math.max(min, value + by)).toFixed(2)));
  const button = `grid place-items-center rounded-full border-[1.5px] border-line-strong text-2xl font-bold focus:outline-none focus-visible:ring-2 focus-visible:ring-accent ${compact ? "h-11 w-11" : "h-14 w-14"}`;
  return (
    <div role="group" aria-label={label}>
      <p className="text-center text-sm font-bold text-ink-2">{label}</p>
      <div className="flex items-center justify-between gap-2">
        <button type="button" className={button} aria-label={`Less, ${label}`} onClick={() => move(-step)}>−</button>
        <output className={`tabular font-extrabold leading-tight tracking-[-0.045em] ${compact ? "text-3xl" : "text-[50px]"}`}>
          {formatValue(value, decimals)}
          {unit && <span className="ml-1 text-lg tracking-normal text-ink-2">{unit}</span>}
        </output>
        <button type="button" className={button} aria-label={`More, ${label}`} onClick={() => move(step)}>+</button>
      </div>
      {!compact && <input type="range" className="slider" min={min} max={max} step={step} value={value} aria-label={label} onChange={(e) => onChange(Number(e.target.value))} />}
    </div>
  );
}

/** Confirms a quick save on the dashboard, with the score before and after, and Undo. `score` is undefined while data reloads. */
export function LoggedNotice({ score }: { score: number | null | undefined }) {
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const logged = (location.state as { logged?: Logged } | null)?.logged;
  const clear = () => navigate(location.pathname, { replace: true, state: null });
  const undo = useMutation({
    mutationFn: (l: Logged) => (l.kind === "lift" ? api.deleteWorkout(l.id) : l.kind === "conditioning" ? api.deleteConditioning(l.id) : api.deleteAssessment(l.id)),
    onSuccess: async () => {
      await refreshLogs(queryClient);
      clear();
    },
  });
  if (!logged) return null;
  const test = logged.kind === "sprint" || logged.kind === "jump";
  const was = logged.before === null ? null : Math.round(logged.before);
  const now = typeof score === "number" ? Math.round(score) : null;
  const message = undo.isError ? "Couldn't undo. Delete it in History." : test && was !== null && now !== null ? (was === now ? `Saved. Still ${now}%` : `Saved. ${was}% → ${now}%`) : "Saved";
  return (
    <div role="status" className="fixed bottom-[calc(72px+env(safe-area-inset-bottom))] left-1/2 z-50 flex max-w-[calc(100vw-24px)] -translate-x-1/2 items-center gap-1 whitespace-nowrap rounded-full bg-sand py-1.5 pl-[18px] pr-2 text-[15px] font-bold text-on-sand shadow-xl md:bottom-8">
      {message}
      <button type="button" disabled={undo.isPending} onClick={() => undo.mutate(logged)} className="min-h-10 px-3 font-extrabold underline underline-offset-[3px]">Undo</button>
      <button type="button" onClick={clear} aria-label="Close" className="grid h-10 w-10 place-items-center text-lg">×</button>
    </div>
  );
}
