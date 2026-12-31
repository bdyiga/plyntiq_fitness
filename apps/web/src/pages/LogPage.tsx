import type { WorkoutDto } from "@plyntiq/shared";
import { useState, type ReactNode } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { FinishedCard, useFinished } from "../components/FinishedCard";
import { QUICK_LOGS, QuickLog, type QuickKind } from "../components/QuickLog";
import { Button, PageHeader, SecondaryButton, Skeleton } from "../components/ui";
import { updateDevice, useDevice } from "../lib/device-store";
import { buildReadiness, useSportTests } from "../lib/readiness";
import { useExercises, useRecentWorkouts } from "../lib/use-log-data";
import { useMe } from "../lib/use-me";
import { useTrainingData } from "../lib/use-training-data";
import { byExercise, countDone, countSets, dayName, differentSessions, draftFrom, sessionName } from "../lib/workout-draft";

const drawing = (d: string) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" className="h-7 w-7 shrink-0 text-accent" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d={d} />
  </svg>
);

const ICONS: Record<QuickKind, ReactNode> = {
  lift: drawing("M2 9v6M5 6.5v11M19 6.5v11M22 9v6M5 12h14"),
  sprint: drawing("M12 6a7.5 7.5 0 1 0 0 15 7.5 7.5 0 0 0 0-15zM12 13.5l3-3.5M10 2.5h4M12 2.5V6"),
  jump: drawing("M12 16V4M7 9l5-5 5 5M4 20.5h16"),
  conditioning: drawing("M2 12h5l2.5-6 4.5 12 2.5-6H22"),
};

const MORE = [
  { to: "/assessments/camera", title: "Time a sprint with the camera" },
  { to: "/import", title: "Import past records" },
];

const SHOWN = 3;

/** Start a workout from an earlier one, or log a single result; the full forms are below. */
export function LogPage() {
  const { data: me } = useMe();
  const { data, isError } = useTrainingData();
  const profile = me?.profile ?? null;
  const sportTests = useSportTests(profile?.primarySportId);
  // "/log?open=sprint" goes straight to that sheet, as the next step on Home does.
  const [params] = useSearchParams();
  const asked = params.get("open");
  const [open, setOpen] = useState<QuickKind | null>(asked && asked in QUICK_LOGS ? (asked as QuickKind) : null);
  const before = profile && data && sportTests.data ? buildReadiness(profile, data.assessments, sportTests.data, data.today).score : null;

  return (
    <div className="space-y-4">
      <PageHeader title="Log" />
      {me && <Workout userId={me.user.id} />}
      <h2 className="px-1 pt-2 text-sm font-extrabold text-ink-2">Log one thing</h2>
      <ul aria-label="Log one thing" className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        {(Object.keys(QUICK_LOGS) as QuickKind[]).map((k) => (
          <li key={k}>
            <button
              type="button"
              onClick={() => setOpen(k)}
              className="flex min-h-[60px] w-full items-center gap-2 rounded-[18px] border border-line bg-surface px-2.5 text-left text-sm sm:text-[15px] font-bold transition-transform duration-150 active:scale-[0.98] focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              {ICONS[k]}
              {QUICK_LOGS[k].title}
            </button>
          </li>
        ))}
      </ul>
      <h2 className="px-1 pt-2 text-sm font-extrabold text-ink-2">More ways to add records</h2>
      <ul className="divide-y divide-line overflow-hidden rounded-[22px] border border-line bg-surface">
        {MORE.map((m) => (
          <li key={m.to}>
            <Link to={m.to} className="flex min-h-14 items-center justify-between px-[18px] font-bold hover:bg-surface-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent">
              {m.title}
              <span aria-hidden="true">→</span>
            </Link>
          </li>
        ))}
      </ul>
      {/* Opened by a link, the sheet waits for the last result so it can start from it. */}
      {open && profile && (data || isError || !asked) && <QuickLog key={open} kind={open} data={data} unit={profile.preferredWeightUnit} before={before} onClose={() => setOpen(null)} />}
    </div>
  );
}

/** The workout just finished, one left unfinished, a quick note, and earlier ones to start from. */
function Workout({ userId }: { userId: string }) {
  const navigate = useNavigate();
  const { draft, note } = useDevice(userId);
  const finished = useFinished();
  const recent = useRecentWorkouts(userId);
  const exercises = useExercises(userId).data ?? [];
  const [all, setAll] = useState(false);
  const sessions = differentSessions(recent.data ?? []);
  const done = draft ? countDone(draft) : 0;

  function begin(from: WorkoutDto | null) {
    if (done > 0 && !window.confirm(`Replace your unfinished workout? You ticked ${done} of ${draft ? countSets(draft) : 0} sets.`)) return;
    updateDevice(userId, () => ({ draft: from && draftFrom(from, sessionName(from, exercises)) }));
    navigate("/workouts/new");
  }

  return (
    <>
      {finished && <FinishedCard userId={userId} workout={finished} canUndo={!draft} />}
      {draft && (
        <section aria-label="Unfinished workout" className="space-y-2.5 rounded-[22px] border border-line bg-surface p-4">
          <p className="flex justify-between gap-3 font-extrabold">
            {draft.name}, unfinished <span className="tabular text-ink-2">{done} of {countSets(draft)}</span>
          </p>
          <div className="flex gap-2.5">
            <Button wide={false} onClick={() => navigate("/workouts/new")}>Carry on</Button>
            <SecondaryButton className="min-h-11" onClick={() => (done === 0 || window.confirm("Delete this unfinished workout?")) && updateDevice(userId, () => ({ draft: null }))}>Delete</SecondaryButton>
          </div>
        </section>
      )}
      <button type="button" onClick={() => navigate("/workouts/note")} className="flex min-h-[68px] w-full items-center gap-3.5 rounded-[22px] border border-line bg-surface px-4 py-3 text-left transition-transform duration-150 active:scale-[0.98] focus:outline-none focus-visible:ring-2 focus-visible:ring-accent">
        {drawing("M4 20l1-4L16.5 4.5a2.1 2.1 0 0 1 3 3L8 19zM14.5 6.5l3 3M12 20h8")}
        <span className="min-w-0">
          <span className="block text-lg font-extrabold tracking-tight">Quick note</span>
          <span className="block truncate text-sm font-semibold text-ink-2">{note.trim() ? `Carry on: “${note.trim()}”` : "Type your workout, then check it"}</span>
        </span>
      </button>
      {recent.isPending ? (
        <Skeleton className="h-52 rounded-[22px]" />
      ) : (
        sessions.length > 0 && (
          <section aria-label="Start from an earlier workout" className="space-y-2.5">
            <h2 className="px-1 text-sm font-extrabold text-ink-2">Repeat a past workout</h2>
            <ul className="space-y-2.5">
              {sessions.slice(0, all ? undefined : SHOWN).map((w) => (
                <li key={w.id}><SessionButton workout={w} name={sessionName(w, exercises)} onClick={() => begin(w)} /></li>
              ))}
            </ul>
            {sessions.length > SHOWN && !all && (
              <button type="button" onClick={() => setAll(true)} className="min-h-11 w-full rounded-lg text-[15px] font-bold text-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-accent">Show more</button>
            )}
          </section>
        )
      )}
      <Button size="lg" onClick={() => begin(null)}>New workout</Button>
    </>
  );
}

/** One navy button per earlier session, saying in words how big it was. */
function SessionButton({ workout, name, onClick }: { workout: WorkoutDto; name: string; onClick: () => void }) {
  const exercises = byExercise(workout);
  const others = exercises.length - 1;
  const first = exercises[0]!.name;
  const sets = exercises.reduce((n, e) => n + e.sets.length, 0);
  return (
    <button
      type="button"
      onClick={onClick}
      className="night-grid flex min-h-[76px] w-full items-center justify-between gap-3 rounded-[22px] bg-night px-4 py-3.5 text-left text-night-ink transition-transform duration-150 active:scale-[0.98] focus:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-bg"
    >
      <span className="min-w-0">
        <span className="block text-lg font-extrabold tracking-tight">{name}</span>
        <span className="block text-sm font-semibold text-night-ink-2">
          {dayName(workout.workoutDate)}
          {others > 0 ? `: ${first.toLowerCase()} and ${others} more` : ""}
        </span>
      </span>
      <span className="shrink-0 text-right text-sm font-bold text-night-ink-2">
        {exercises.length} {exercises.length === 1 ? "exercise" : "exercises"}
        <span className="block">{sets} {sets === 1 ? "set" : "sets"}</span>
      </span>
    </button>
  );
}
