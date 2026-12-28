import { type ExerciseDto, type WeightUnit, type WorkoutDto } from "@plyntiq/shared";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "react-router";
import { CustomExerciseForm } from "../components/CustomExerciseForm";
import { Button, Field, inputClass, SecondaryButton, Segmented, Sheet, TextAreaField } from "../components/ui";
import { updateDevice, useDevice } from "../lib/device-store";
import { localToday } from "../lib/format";
import { useExercises, useRecentWorkouts } from "../lib/use-log-data";
import { useMe } from "../lib/use-me";
import { finishWorkout, sendWaiting } from "../lib/waiting-workouts";
import {
  addExercise,
  addSet,
  blankDraft,
  countDone,
  countSets,
  current,
  editSet,
  editTargets,
  inUnit,
  newExercise,
  parseLoad,
  removeExercise,
  removeSet,
  REPS_MAX,
  stepLoad,
  targets,
  tick,
  type DraftExercise,
  type WorkoutDraft,
} from "../lib/workout-draft";
import type { FinishedState } from "../components/FinishedCard";

type OpenSheet = { kind: "pick" } | { kind: "exercise"; at: number; type?: boolean } | { kind: "set"; at: number; set: number } | { kind: "left" };

const REP_CHOICES = [1, 3, 4, 5, 6, 8, 10, 12, 15, 20];
const RPE_CHOICES = [6, 7, 7.5, 8, 8.5, 9, 9.5, 10];
const plural = (n: number) => `${n} ${n === 1 ? "set" : "sets"}`;

/**
 * Logging a workout: every set is a button to tick, started from an earlier
 * workout on the Log screen or built here. Each change is saved on the phone
 * straight away, so a reload, a call or a closed app loses nothing.
 */
export function TickListPage() {
  const { data: me } = useMe();
  if (!me?.profile) return null;
  return <TickList key={me.user.id} userId={me.user.id} unit={me.profile.preferredWeightUnit} />;
}

function TickList({ userId, unit }: { userId: string; unit: WeightUnit }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const kept = useDevice(userId).draft;
  const [blank] = useState(blankDraft);
  const draft = kept ?? blank;
  const exercises = useExercises(userId);
  const recent = useRecentWorkouts(userId);
  const [sheet, setSheet] = useState<OpenSheet | null>(draft.exercises.length ? null : { kind: "pick" });
  const [problem, setProblem] = useState<string | null>(null);
  const [knowsEdit, setKnowsEdit] = useState(false);

  const total = countSets(draft);
  const done = countDone(draft);
  const close = () => setSheet(null);

  function save(next: WorkoutDraft) {
    setProblem(null);
    // An untouched new workout isn't worth keeping.
    const empty = !next.exercises.length && !next.note && !next.date;
    updateDevice(userId, () => ({ draft: empty ? null : next }));
  }

  /** Opens the weight box instead of ticking when an exercise still has no weight. */
  const needsWeight = (at: number) => {
    const missing = targets(draft.exercises[at]!).some((s) => s.load === null);
    if (missing) setSheet({ kind: "exercise", at, type: true });
    return missing;
  };

  function tapSet(at: number, set: number) {
    if (draft.exercises[at]!.sets[set]!.done) {
      setKnowsEdit(true);
      setSheet({ kind: "set", at, set });
    } else if (!needsWeight(at)) save(tick(draft, at, set));
  }

  function complete() {
    if (done > 0 && done < total && sheet?.kind !== "left") {
      setSheet({ kind: "left" });
      return;
    }
    const wrong = finishWorkout(userId, draft);
    if (wrong) {
      close();
      setProblem(wrong);
      return;
    }
    void sendWaiting(userId, queryClient);
    navigate("/log", { replace: true, state: { finished: draft } satisfies FinishedState });
  }

  const hint = done && !knowsEdit ? "Tap a ticked set again to change it." : done && done < total ? "+ and − change the sets you haven't ticked." : "Tap a set when it's done.";

  return (
    <div className="paper-grid min-h-dvh bg-bg">
      <header className="night-grid sticky top-0 z-30 bg-night text-night-ink">
        <div className="mx-auto max-w-xl px-4 pb-3 pt-1.5">
          <div className="flex min-h-11 items-center gap-1">
            <button type="button" aria-label="Back to Log" onClick={() => navigate("/log")} className="-ml-3 grid h-11 w-11 shrink-0 place-items-center rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-sand">
              <Icon d="M15 5l-7 7 7 7" className="h-6 w-6" />
            </button>
            <h1 className="min-w-0 flex-1 truncate text-lg font-extrabold tracking-tight">{draft.name}</h1>
            {total > 0 && <p className="tabular font-bold">{done} of {total}</p>}
          </div>
          <div aria-hidden="true" className="h-[5px] overflow-hidden rounded-full bg-night-ink/20">
            <div className="h-full rounded-full bg-sand transition-[width] duration-200" style={{ width: `${total ? (done / total) * 100 : 0}%` }} />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-xl space-y-3 px-4 pb-36 pt-4">
        {draft.exercises.length > 0 ? <p className="text-center text-sm font-semibold text-ink-2">{hint}</p> : <p className="py-8 text-center font-semibold text-ink-2">Nothing here yet. Add an exercise.</p>}
        {draft.exercises.map((e, at) => (
          <ExerciseCard
            key={e.exerciseId}
            exercise={e}
            onStep={(way) => save(editTargets(draft, at, (s) => ({ load: stepLoad(s, way) })))}
            onOpen={() => setSheet({ kind: "exercise", at, type: targets(e).some((s) => s.load === null) })}
            onTickAll={() => needsWeight(at) || save(tick(draft, at))}
            onSet={(set) => tapSet(at, set)}
            onAddSet={() => save(addSet(draft, at))}
          />
        ))}
        <button type="button" onClick={() => setSheet({ kind: "pick" })} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-line-strong font-bold text-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-accent">
          <Icon d="M12 5v14M5 12h14" className="h-5 w-5" /> Add exercise
        </button>
        {draft.exercises.length > 0 && <NoteAndDate draft={draft} onChange={(part) => save({ ...draft, ...part })} />}
      </main>

      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-bg pb-[env(safe-area-inset-bottom)]">
        <div className="mx-auto max-w-xl space-y-2 px-4 py-3">
          {problem && <p role="alert" className="text-center text-sm font-bold text-danger">{problem}</p>}
          <Button size="lg" onClick={complete}>{done ? `Finish with ${plural(done)}` : "Finish"}</Button>
        </div>
      </div>

      {sheet?.kind === "pick" && (
        <PickSheet
          draft={draft}
          exercises={exercises.data}
          failed={exercises.isError}
          recent={recent.data ?? []}
          onClose={close}
          onToggle={(x) => {
            const at = draft.exercises.findIndex((e) => e.exerciseId === x.id);
            save(at < 0 ? addExercise(draft, newExercise(x, recent.data ?? [], unit)) : removeExercise(draft, at));
          }}
        />
      )}
      {sheet?.kind === "exercise" && draft.exercises[sheet.at] && <ExerciseSheet draft={draft} at={sheet.at} type={sheet.type ?? false} onChange={save} onClose={close} />}
      {sheet?.kind === "set" && draft.exercises[sheet.at]?.sets[sheet.set] && <SetSheet draft={draft} at={sheet.at} set={sheet.set} onChange={save} onClose={close} />}
      {sheet?.kind === "left" && (
        <Sheet title={`Save the ${done} you ticked?`} close="Keep going" onClose={close}>
          <p className="text-ink-2">{total - done === 1 ? "One set isn't ticked and won't be saved." : `${total - done} sets aren't ticked and won't be saved.`}</p>
          <Button onClick={complete}>Save {plural(done)}</Button>
        </Sheet>
      )}
    </div>
  );
}

const Icon = ({ d, className }: { d: string; className: string }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" className={className} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <path d={d} />
  </svg>
);

const focus = "focus:outline-none focus-visible:ring-2 focus-visible:ring-accent";

function Round({ label, onClick, children }: { label: string; onClick: () => void; children: string }) {
  return (
    <button type="button" aria-label={label} onClick={onClick} className={`grid h-12 w-12 shrink-0 place-items-center rounded-full border-[1.5px] border-line-strong text-2xl font-bold active:bg-surface-2 ${focus}`}>
      {children}
    </button>
  );
}

const weight = (load: number | null, unit: WeightUnit) =>
  load === null ? <span className="text-lg">Add weight</span> : load === 0 ? <span className="text-lg">Body weight</span> : <>{load}<span className="ml-1 text-base tracking-normal text-ink-2">{unit}</span></>;

interface ExerciseCardProps {
  exercise: DraftExercise;
  onStep: (way: 1 | -1) => void;
  onOpen: () => void;
  onTickAll: () => void;
  onSet: (set: number) => void;
  onAddSet: () => void;
}

function ExerciseCard({ exercise, onStep, onOpen, onTickAll, onSet, onAddSet }: ExerciseCardProps) {
  const { name, sets } = exercise;
  const next = current(exercise);
  const left = sets.some((s) => !s.done);
  return (
    <section aria-label={name} className="space-y-2.5 rounded-[22px] border border-line bg-surface p-4">
      <div className="flex min-h-9 items-center justify-between gap-3">
        <h2 className="min-w-0 text-lg font-extrabold leading-tight tracking-tight">{name}</h2>
        {left ? (
          <button type="button" aria-label={`Tick all, ${name}`} onClick={onTickAll} className={`-my-1 min-h-11 shrink-0 rounded-lg px-1 text-[15px] font-bold text-accent ${focus}`}>Tick all</button>
        ) : (
          <p className="shrink-0 text-[15px] font-bold text-ink-2">All done</p>
        )}
      </div>
      <div className="flex items-center justify-between gap-2">
        <Round label={`Less weight, ${name}`} onClick={() => onStep(-1)}>−</Round>
        <button type="button" aria-label={`Change ${name}: weight, reps or sets`} onClick={onOpen} className={`tabular min-h-12 flex-1 whitespace-nowrap rounded-xl text-[31px] font-extrabold leading-none tracking-[-0.04em] ${focus}`}>
          {weight(next.load, next.unit)}
        </button>
        <Round label={`More weight, ${name}`} onClick={() => onStep(1)}>+</Round>
      </div>
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(48px,1fr))] gap-[7px]">
        {sets.map((s, i) => {
          const other = s.load !== null && (s.load !== next.load || s.unit !== next.unit) ? `${s.load} ${s.unit}` : null;
          return (
            <li key={i}>
              <button
                type="button"
                aria-pressed={s.done}
                aria-label={`${name}, set ${i + 1}: ${s.reps} reps${other ? ` at ${other}` : ""}${s.done ? ", done" : ""}`}
                onClick={() => onSet(i)}
                className={`tabular grid h-14 w-full place-content-center justify-items-center rounded-2xl border-[1.5px] text-xl font-extrabold leading-none transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface ${
                  s.done ? "border-accent bg-accent text-on-accent" : "border-line-strong active:bg-surface-2"
                }`}
              >
                {s.done && <Icon d="M5 12.5l4.5 4.5L19 7.5" className="mb-0.5 h-4 w-4" />}
                {s.reps}
                {(other || !s.done) && <span className={`mt-0.5 whitespace-nowrap text-xs font-bold ${s.done ? "" : "text-ink-2"}`}>{other ? (s.unit === next.unit ? s.load : other) : "reps"}</span>}
              </button>
            </li>
          );
        })}
        <li>
          <button type="button" aria-label={`Add a set, ${name}`} onClick={onAddSet} className={`grid h-14 w-full place-items-center rounded-2xl border-[1.5px] border-dashed border-line-strong text-xl font-semibold text-ink-2 ${focus}`}>+</button>
        </li>
      </ul>
    </section>
  );
}

function NoteAndDate({ draft, onChange }: { draft: WorkoutDraft; onChange: (part: Partial<WorkoutDraft>) => void }) {
  return (
    <details className="text-[15px]" open={Boolean(draft.note || draft.date)}>
      <summary className={`flex min-h-11 cursor-pointer list-none items-center justify-center font-bold text-accent [&::-webkit-details-marker]:hidden ${focus} rounded-lg`}>Note or another day</summary>
      <div className="mt-2 space-y-4 rounded-[22px] border border-line bg-surface p-4">
        <TextAreaField label="Note (optional)" name="note" value={draft.note} maxLength={2000} onChange={(e) => onChange({ note: e.target.value })} />
        <Field label="Day" name="day" type="date" max={localToday()} value={draft.date ?? draft.tickedOn ?? localToday()} onChange={(e) => onChange({ date: e.target.value || null })} />
      </div>
    </details>
  );
}

function PickSheet({ draft, exercises, failed, recent, onToggle, onClose }: { draft: WorkoutDraft; exercises: ExerciseDto[] | undefined; failed: boolean; recent: readonly WorkoutDto[]; onToggle: (x: ExerciseDto) => void; onClose: () => void }) {
  const [search, setSearch] = useState("");
  const used = new Set(recent.flatMap((w) => w.sets.map((s) => s.exerciseId)));
  const q = search.trim().toLowerCase();
  const shown = [...(exercises ?? [])].sort((a, b) => Number(used.has(b.id)) - Number(used.has(a.id))).filter((x) => x.name.toLowerCase().includes(q));
  return (
    <Sheet title="Add exercises" onClose={onClose}>
      <input type="search" aria-label="Search exercises" placeholder="Search" value={search} onChange={(e) => setSearch(e.target.value)} className={inputClass} />
      <ul className="max-h-[44dvh] divide-y divide-line overflow-y-auto rounded-2xl border border-line">
        {shown.map((x) => {
          const mine = draft.exercises.find((e) => e.exerciseId === x.id);
          const ticked = mine?.sets.some((s) => s.done);
          return (
            <li key={x.id}>
              <button type="button" aria-pressed={Boolean(mine)} disabled={ticked} onClick={() => onToggle(x)} className={`flex min-h-12 w-full items-center justify-between gap-3 px-4 text-left font-bold focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent ${mine ? "bg-surface-2" : ""}`}>
                {x.name}
                {mine && <Icon d="M5 12.5l4.5 4.5L19 7.5" className="h-5 w-5 shrink-0" />}
              </button>
            </li>
          );
        })}
        {!shown.length && <li className="px-4 py-3 text-ink-2">{exercises ? "No match" : failed ? "We couldn't load the exercises. Check your signal." : "Loading…"}</li>}
      </ul>
      <CustomExerciseForm onCreated={onToggle} />
    </Sheet>
  );
}

interface EditSheetProps {
  draft: WorkoutDraft;
  at: number;
  onChange: (d: WorkoutDraft) => void;
  onClose: () => void;
}

const Choices = ({ label, children, columns }: { label: string; children: ReactNode; columns: string }) => (
  <div role="group" aria-label={label}>
    <p className="mb-1.5 text-sm font-bold text-ink-2">{label}</p>
    <div className={`grid gap-[7px] ${columns}`}>{children}</div>
  </div>
);

const Choice = ({ on, onClick, children, name }: { on: boolean; onClick: () => void; children: number; name: string }) => (
  <button type="button" aria-pressed={on} aria-label={`${name} ${children}`} onClick={onClick} className={`tabular min-h-11 rounded-xl border-[1.5px] font-bold focus:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface ${on ? "border-accent bg-accent text-on-accent" : "border-line-strong"}`}>
    {children}
  </button>
);

function Row({ label, value, less, more }: { label: string; value: ReactNode; less: () => void; more: () => void }) {
  return (
    <div role="group" aria-label={label}>
      <p className="text-sm font-bold text-ink-2">{label}</p>
      <div className="flex items-center justify-between gap-2">
        <Round label={`Less, ${label}`} onClick={less}>−</Round>
        <output className="tabular whitespace-nowrap text-3xl font-extrabold tracking-[-0.04em]">{value}</output>
        <Round label={`More, ${label}`} onClick={more}>+</Round>
      </div>
    </div>
  );
}

/** Weight, reps and number of sets for a whole exercise. */
function ExerciseSheet({ draft, at, type, onChange, onClose }: EditSheetProps & { type: boolean }) {
  const e = draft.exercises[at]!;
  const now = targets(e);
  const shown = current(e);
  const [text, setText] = useState(shown.load === null ? "" : String(shown.load));
  const wrong = parseLoad(text) === undefined;
  const input = useRef<HTMLInputElement>(null);
  // Straight to the keyboard when the weight is all that's missing.
  useEffect(() => {
    if (type) input.current?.focus();
  }, [type]);

  function changeUnit(u: WeightUnit) {
    const next = editTargets(draft, at, (s) => inUnit(s, u));
    const { load } = current(next.exercises[at]!);
    setText(load === null ? "" : String(load));
    onChange(next);
  }

  return (
    <Sheet title={e.name} onClose={onClose}>
      <form
        onSubmit={(ev) => {
          ev.preventDefault();
          onClose();
        }}
        className="space-y-1.5"
        noValidate
      >
        <label htmlFor="all-weight" className="block text-sm font-bold text-ink-2">Weight (0 for body weight)</label>
        <div className="flex items-center gap-3">
          <input
            ref={input}
            id="all-weight"
            inputMode="decimal"
            autoComplete="off"
            value={text}
            aria-invalid={wrong || undefined}
            onChange={(ev) => {
              setText(ev.target.value);
              const load = parseLoad(ev.target.value);
              if (load !== undefined) onChange(editTargets(draft, at, () => ({ load })));
            }}
            className={`${inputClass} tabular text-2xl font-extrabold ${wrong ? "border-danger" : ""}`}
          />
          <Segmented<WeightUnit> label="Unit" options={[{ id: "kg", label: "kg" }, { id: "lb", label: "lb" }]} value={shown.unit} onChange={changeUnit} />
        </div>
        {wrong && <p role="alert" className="text-sm text-danger">Use a number up to 2000</p>}
      </form>
      <Choices label="Reps, each set" columns="grid-cols-5">
        {REP_CHOICES.map((n) => <Choice key={n} name="Reps" on={now.every((s) => s.reps === n)} onClick={() => onChange(editTargets(draft, at, () => ({ reps: n })))}>{n}</Choice>)}
      </Choices>
      <Row label="Sets" value={e.sets.length} less={() => e.sets.length > 1 && onChange(removeSet(draft, at))} more={() => onChange(addSet(draft, at))} />
      <button type="button" onClick={() => {
        if (e.sets.some((s) => s.done) && !window.confirm(`Remove ${e.name}? Its ticked sets go too.`)) return;
        onClose();
        onChange(removeExercise(draft, at));
      }} className="min-h-11 justify-self-start font-bold text-danger">Remove exercise</button>
    </Sheet>
  );
}

/** One ticked set that went differently. */
function SetSheet({ draft, at, set, onChange, onClose }: EditSheetProps & { set: number }) {
  const e = draft.exercises[at]!;
  const s = e.sets[set]!;
  const edit = (change: Parameters<typeof editSet>[3]) => onChange(editSet(draft, at, set, change));
  return (
    <Sheet title={`${e.name}, set ${set + 1}`} onClose={onClose}>
      <Row label="Reps" value={s.reps} less={() => edit({ reps: Math.max(1, s.reps - 1) })} more={() => edit({ reps: Math.min(REPS_MAX, s.reps + 1) })} />
      <Row label="Weight, this set only" value={weight(s.load, s.unit)} less={() => edit({ load: stepLoad(s, -1) })} more={() => edit({ load: stepLoad(s, 1) })} />
      <Choices label="How hard, out of 10 (optional)" columns="grid-cols-4">
        {RPE_CHOICES.map((n) => <Choice key={n} name="RPE" on={s.rpe === n} onClick={() => edit({ rpe: s.rpe === n ? null : n })}>{n}</Choice>)}
      </Choices>
      <div className="flex justify-between gap-3">
        <SecondaryButton onClick={() => { edit({ done: false }); onClose(); }}>Not done yet</SecondaryButton>
        <SecondaryButton onClick={() => { onClose(); onChange(removeSet(draft, at, set)); }}>Remove set</SecondaryButton>
      </div>
    </Sheet>
  );
}
