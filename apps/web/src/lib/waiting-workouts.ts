import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useEffect, useSyncExternalStore } from "react";
import { api, ApiRequestError, queryKeys } from "./api";
import { readDevice, updateDevice, useDevice, waitingId, type Waiting } from "./device-store";
import { finish, type WorkoutDraft } from "./workout-draft";

/**
 * The way from a finished workout to the account. Every workout is put in the
 * phone's waiting list first and sent from there, with or without a signal,
 * so there is one path to get right. The workout's ID is made on the phone:
 * sending it again after a lost answer finds the saved one (docs/offline.md).
 */

/** Why the list isn't moving. `null` when it is empty, being sent, or only holds refused workouts. */
export type Holdup = "unreachable" | "signed-out" | "wrong-account";

let holdup: Holdup | null = null;
let sending: Promise<void> | null = null;
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((l) => l());

const setWaiting = (userId: string, change: (w: Waiting[]) => Waiting[]) => updateDevice(userId, (r) => ({ waiting: change(r.waiting) }));

/** Moves the draft to the waiting list in one write, so it can't be lost or saved twice in between. */
export function finishWorkout(userId: string, draft: WorkoutDraft): string | null {
  const done = finish(draft);
  if ("problem" in done) return done.problem;
  updateDevice(userId, (r) => ({ draft: null, waiting: [...r.waiting.filter((w) => waitingId(w) !== draft.id), { kind: "save", input: done.input, draft }] }));
  return null;
}

/**
 * Takes a finished workout back to the tick list. It may have reached the
 * account already, even if no answer came back, so it is also removed there,
 * and goes on under a new ID.
 */
export function takeBack(userId: string, draft: WorkoutDraft) {
  updateDevice(userId, (r) => ({
    draft: { ...draft, id: crypto.randomUUID() },
    waiting: [...r.waiting.filter((w) => waitingId(w) !== draft.id), { kind: "remove", id: draft.id }],
  }));
}

/** Brings a refused workout back to be put right. It was never saved, so only the phone changes. */
export function reopenRefused(userId: string, draft: WorkoutDraft) {
  updateDevice(userId, (r) => ({ draft: { ...draft, id: crypto.randomUUID() }, waiting: r.waiting.filter((w) => waitingId(w) !== draft.id) }));
}

/** Drops a workout the API refused. It was never saved, so there is nothing to remove from the account. */
export const discardWaiting = (userId: string, id: string) => setWaiting(userId, (all) => all.filter((w) => waitingId(w) !== id));

/** Sends what's waiting, oldest first. Calls made while it runs join the same run. */
export function sendWaiting(userId: string, queryClient: QueryClient): Promise<void> {
  sending ??= run(userId, queryClient).finally(() => {
    sending = null;
    tell();
  });
  tell();
  return sending;
}

async function run(userId: string, queryClient: QueryClient) {
  let changed = false;
  holdup = null;
  for (;;) {
    const next = readDevice(userId).waiting.find((w) => w.kind === "remove" || !w.refused);
    if (!next) break;
    const id = waitingId(next);
    try {
      if (next.kind === "save") await api.sendWorkout(userId, next.input);
      else await api.sendRemoval(userId, id);
      changed = true;
    } catch (err) {
      const status = err instanceof ApiRequestError ? err.status : 0;
      // An undone workout that never arrived: nothing to remove.
      if (!(next.kind === "remove" && status === 404)) {
        const refused = next.kind === "save" ? refusal(err) : null;
        if (refused === null) {
          holdup = needsSignIn(err) ? "signed-out" : status === 409 ? "wrong-account" : "unreachable";
          break;
        }
        setWaiting(userId, (all) => all.map((w) => (w.kind === "save" && w.input.id === id ? { ...w, refused } : w)));
        continue;
      }
    }
    // Undo may have swapped the entry for a removal meanwhile; that one still has to go out.
    setWaiting(userId, (all) => all.filter((w) => waitingId(w) !== id || w.kind !== next.kind));
  }
  if (changed) await queryClient.invalidateQueries({ queryKey: queryKeys.workouts });
  // Lets the sign-in or privacy-notice screen take over; the workouts stay on the phone.
  if (holdup === "signed-out" || holdup === "wrong-account") await queryClient.invalidateQueries({ queryKey: queryKeys.me });
}

/** The sign-in ran out, or the privacy notice has a new version to accept first. */
const needsSignIn = (err: unknown) => err instanceof ApiRequestError && (err.status === 401 || err.body?.error.code === "consent_required");

/** The reason when sending again can't help; null when it can (no answer, server trouble, limits, sign-in, consent). */
function refusal(err: unknown): string | null {
  if (!(err instanceof ApiRequestError)) return null;
  const code = err.body?.error.code;
  if (err.status >= 500 || [401, 403, 408, 429].includes(err.status) || code === "wrong_account" || !err.body) return null;
  return Object.values(err.issues)[0] ?? err.message;
}

const RETRY_MS = 30_000;

/** Keeps the waiting list moving while the app is open: on opening, on coming back, when a signal returns, and every 30 seconds. */
export function useWaitingWorkouts(userId: string) {
  const queryClient = useQueryClient();
  const { waiting } = useDevice(userId);
  const state = useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => (sending ? "sending" : (holdup ?? "idle")),
  );
  const pending = waiting.some((w) => w.kind === "remove" || !w.refused);

  useEffect(() => {
    if (!pending) return;
    const send = () => void (document.visibilityState === "visible" && sendWaiting(userId, queryClient));
    send();
    window.addEventListener("online", send);
    document.addEventListener("visibilitychange", send);
    const timer = setInterval(send, RETRY_MS);
    return () => {
      window.removeEventListener("online", send);
      document.removeEventListener("visibilitychange", send);
      clearInterval(timer);
    };
  }, [userId, pending, queryClient]);

  return { waiting, state };
}
