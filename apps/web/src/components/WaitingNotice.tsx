import { useQueryClient } from "@tanstack/react-query";
import { useLocation, useNavigate } from "react-router";
import { readDevice, waitingId } from "../lib/device-store";
import { discardWaiting, reopenRefused, sendWaiting, useWaitingWorkouts } from "../lib/waiting-workouts";
import { dayName } from "../lib/workout-draft";
import { useFinished } from "./FinishedCard";
import { SecondaryButton } from "./ui";

/**
 * On every signed-in screen: finished workouts that aren't in the account
 * yet. Also what sends them, by being on screen (useWaitingWorkouts).
 */
export function WaitingNotice({ userId }: { userId: string }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { waiting, state } = useWaitingWorkouts(userId);
  const justFinished = useFinished();
  const onLog = useLocation().pathname === "/log";

  // The Log screen's own card already speaks for the one just finished.
  const held = waiting.filter((w) => w.kind === "save" && !w.refused && !(onLog && justFinished?.id === waitingId(w))).length;
  const refused = waiting.flatMap((w) => (w.kind === "save" && w.refused ? [w] : []));
  const stuck = held > 0 && state !== "sending" && state !== "idle";
  if (!stuck && !refused.length) return null;

  return (
    <div className="mb-4 space-y-3">
      {refused.map((w) => (
        <section key={w.input.id} role="alert" className="space-y-2.5 rounded-[22px] border border-danger bg-danger-soft p-4">
          <p className="font-bold text-danger">{dayName(w.input.workoutDate)}'s workout isn't saved: {w.refused}</p>
          <div className="flex gap-2.5">
            <SecondaryButton
              onClick={() => {
                if (readDevice(userId).draft && !window.confirm("Replace your unfinished workout?")) return;
                reopenRefused(userId, w.draft);
                navigate("/workouts/new");
              }}
            >
              Fix it
            </SecondaryButton>
            <SecondaryButton onClick={() => window.confirm("Delete this workout? It isn't in your account.") && discardWaiting(userId, w.input.id)}>Delete</SecondaryButton>
          </div>
        </section>
      ))}
      {stuck && (
        <section className="flex items-center justify-between gap-3 rounded-[22px] border border-line bg-surface py-2 pl-4 pr-2">
          <p role="status" className="text-[15px] font-bold">{held === 1 ? "1 workout is" : `${held} workouts are`} on this phone, waiting for a signal</p>
          <SecondaryButton onClick={() => void sendWaiting(userId, queryClient)} className="shrink-0">Try now</SecondaryButton>
        </section>
      )}
    </div>
  );
}
