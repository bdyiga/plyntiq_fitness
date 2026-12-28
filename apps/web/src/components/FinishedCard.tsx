import { useQueryClient } from "@tanstack/react-query";
import { useLocation, useNavigate } from "react-router";
import { isKept, waitingId } from "../lib/device-store";
import { sendWaiting, takeBack, useWaitingWorkouts } from "../lib/waiting-workouts";
import { doneLines, type WorkoutDraft } from "../lib/workout-draft";
import { SecondaryButton } from "./ui";

/** Passed to the Log screen by the tick list, so it can show what was saved and offer Undo. */
export interface FinishedState {
  finished: WorkoutDraft;
}

export function useFinished(): WorkoutDraft | null {
  return (useLocation().state as Partial<FinishedState> | null)?.finished ?? null;
}

/** What was just logged, and honestly where it is: in the account, or still only on this phone. */
export function FinishedCard({ userId, workout, canUndo }: { userId: string; workout: WorkoutDraft; canUndo: boolean }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { waiting, state } = useWaitingWorkouts(userId);
  const mine = waiting.find((w) => w.kind === "save" && waitingId(w) === workout.id);
  // A refused one is explained by the notice above, with a way to fix it.
  if (mine?.kind === "save" && mine.refused) return null;

  const [title, detail] = !mine
    ? ["Saved", null]
    : state === "sending" || state === "idle"
      ? ["Saving…", null]
      : isKept(userId)
        ? ["Saved on this phone", "It goes to your account when you open Plyntiq with a signal."]
        : ["Not saved yet", "This phone won't store it. Keep Plyntiq open until you have a signal."];

  function undo() {
    takeBack(userId, workout);
    void sendWaiting(userId, queryClient);
    navigate("/workouts/new", { replace: true });
  }

  return (
    <section aria-label="Your workout" className="night-grid space-y-3 rounded-[22px] bg-night p-[18px] text-night-ink">
      <div role="status">
        <p className="text-2xl font-extrabold tracking-[-0.03em]">{title}</p>
        {detail && <p className="mt-0.5 text-[15px] text-night-ink-2">{detail}</p>}
      </div>
      <ul className="space-y-1.5 text-[15px] font-bold">
        {doneLines(workout).map((l) => (
          <li key={l.name} className="flex justify-between gap-4">
            {l.name}
            <span className="tabular text-right text-night-ink-2">{l.text}</span>
          </li>
        ))}
      </ul>
      <div className="flex gap-2.5">
        {canUndo && <SecondaryButton onClick={undo} className={onNight}>Undo</SecondaryButton>}
        <SecondaryButton onClick={() => navigate("/log", { replace: true, state: null })} className={onNight}>Close</SecondaryButton>
      </div>
    </section>
  );
}

const onNight = "min-h-11 px-5 !border-night-line/50 !bg-transparent !text-night-ink focus-visible:!ring-sand focus-visible:!ring-offset-night";
