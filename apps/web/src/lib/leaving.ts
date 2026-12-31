import type { QueryClient } from "@tanstack/react-query";
import { authClient } from "./auth-client";
import { forgetAthlete, readDevice } from "./device-store";
import { sendWaiting } from "./waiting-workouts";

/**
 * Signs out and removes everything the phone kept for this athlete. Workouts
 * still waiting are sent first; if they can't be, the athlete decides.
 * Returns what stopped it, null once signed out, or undefined when they chose to stay.
 */
export async function signOut(userId: string, queryClient: QueryClient): Promise<string | null | undefined> {
  if (readDevice(userId).waiting.length) await sendWaiting(userId, queryClient);
  const { waiting, draft, note } = readDevice(userId);
  const unsaved = waiting.filter((w) => w.kind === "save").length;
  const lost = [unsaved && (unsaved === 1 ? "1 workout that isn't in your account yet" : `${unsaved} workouts that aren't in your account yet`), draft && "your unfinished workout", note.trim() && "your quick note"].filter(Boolean).join(" and ");
  if (lost && !window.confirm(`Signing out deletes ${lost} from this phone. Sign out anyway?`)) return undefined;
  try {
    const { error } = await authClient.signOut();
    if (error) throw error;
  } catch {
    return "You need a signal to sign out. Please try again.";
  }
  forgetAthlete(userId);
  queryClient.clear();
  return null;
}

const DELETING = "plyntiq-deleting";

/** Called as the athlete confirms deletion; the server then sends the browser to `/?deleted=1`. */
export function startDeletion(userId: string) {
  try {
    sessionStorage.setItem(DELETING, userId);
  } catch {
    /* nothing kept here either, then */
  }
}

/** On opening: once the account is gone, so is what this phone kept. A made-up link alone does nothing. */
export function finishDeletion() {
  try {
    const userId = sessionStorage.getItem(DELETING);
    if (!userId) return;
    sessionStorage.removeItem(DELETING);
    if (new URLSearchParams(window.location.search).has("deleted")) forgetAthlete(userId);
  } catch {
    /* no storage: nothing kept */
  }
}
