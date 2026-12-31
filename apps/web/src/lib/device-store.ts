import type { CreateWorkoutInput, ExerciseDto, MeDto, WorkoutDto } from "@plyntiq/shared";
import { useSyncExternalStore } from "react";
import type { WorkoutDraft } from "./workout-draft";

/**
 * What Plyntiq keeps on the phone, so logging works without a signal: one
 * record per athlete in localStorage (docs/offline.md).
 *
 * Everything is filed under the athlete's ID and read only for the athlete
 * who is signed in. Signing out or deleting the account removes it. When a
 * sign-in merely runs out, `offline` goes but the unfinished and waiting
 * workouts stay until the same athlete signs in again.
 */
export interface DeviceRecord {
  /** The workout being ticked off, saved after every tap. */
  draft: WorkoutDraft | null;
  /** A quick note being typed, until it becomes a draft. */
  note: string;
  /** Finished workouts on their way to the account, oldest first. */
  waiting: Waiting[];
  /** The last answers from the API that the Log screen needs, for opening with no signal. */
  offline: { me?: MeDto; exercises?: ExerciseDto[]; recent?: WorkoutDto[] };
}

export type Waiting =
  | {
      kind: "save";
      input: CreateWorkoutInput & { id: string };
      /** Kept whole, so Undo and "Fix it" bring the ticks back. */
      draft: WorkoutDraft;
      /** Why the API refused it; it waits for the athlete, not for a signal. */
      refused?: string;
    }
  /** An undone workout that may already have reached the account. */
  | { kind: "remove"; id: string };

export const waitingId = (w: Waiting) => (w.kind === "save" ? w.input.id : w.id);

const PREFIX = "plyntiq-athlete:";
const LAST = "plyntiq-last-athlete";
const EMPTY: DeviceRecord = { draft: null, note: "", waiting: [], offline: {} };

const listeners = new Set<() => void>();
/** Parsed records, so unchanged data keeps its identity between renders. */
const parsed = new Map<string, { raw: string; value: DeviceRecord }>();
/** Used when the browser refuses to store (private mode, storage full): lasts until the app closes. */
const memory = new Map<string, string>();

function readRaw(key: string): string | null {
  const held = memory.get(key);
  if (held !== undefined) return held;
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeRaw(key: string, value: string | null) {
  memory.delete(key);
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    if (value !== null) memory.set(key, value);
  }
}

export function readDevice(userId: string): DeviceRecord {
  const raw = readRaw(PREFIX + userId);
  if (raw === null) return EMPTY;
  const seen = parsed.get(userId);
  if (seen?.raw === raw) return seen.value;
  let value = EMPTY;
  try {
    value = { ...EMPTY, ...(JSON.parse(raw) as Partial<DeviceRecord>) };
  } catch {
    /* unreadable: start clean */
  }
  parsed.set(userId, { raw, value });
  return value;
}

export function updateDevice(userId: string, change: (r: DeviceRecord) => Partial<DeviceRecord>) {
  const now = readDevice(userId);
  const next = { ...now, ...change(now) };
  const raw = JSON.stringify(next);
  if (raw !== readRaw(PREFIX + userId)) {
    writeRaw(PREFIX + userId, raw);
    parsed.set(userId, { raw, value: next });
  }
  listeners.forEach((l) => l());
}

/** False when the last save only reached memory, so closing the app would lose it. */
export const isKept = (userId: string) => !memory.has(PREFIX + userId);

/** Sign-out and account deletion: nothing of this athlete stays on the phone. */
export function forgetAthlete(userId: string) {
  writeRaw(PREFIX + userId, null);
  parsed.delete(userId);
  if (lastAthlete() === userId) writeRaw(LAST, null);
  listeners.forEach((l) => l());
}

/** Who used the app last on this phone, for opening it with no signal. */
export const lastAthlete = () => readRaw(LAST);

/** How many workouts wait here for the athlete whose sign-in ran out. Only a number, for the sign-in screen. */
export function heldWorkouts() {
  const id = lastAthlete();
  return id ? readDevice(id).waiting.filter((w) => w.kind === "save").length : 0;
}

export function rememberMe(me: MeDto) {
  if (lastAthlete() !== me.user.id) writeRaw(LAST, me.user.id);
  keepOffline(me.user.id, { me });
}

export function keepOffline(userId: string, part: DeviceRecord["offline"]) {
  updateDevice(userId, (r) => ({ offline: { ...r.offline, ...part } }));
}

/** The API said nobody is signed in: the app must not open as them again, but their unsaved work stays. */
export function signInRanOut() {
  const id = lastAthlete();
  if (id && readRaw(PREFIX + id) !== null) updateDevice(id, () => ({ offline: {} }));
}

function subscribe(listener: () => void) {
  const other = (e: StorageEvent) => (e.key === null || e.key.startsWith(PREFIX)) && listener();
  listeners.add(listener);
  window.addEventListener("storage", other);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", other);
  };
}

export function useDevice(userId: string | undefined): DeviceRecord {
  return useSyncExternalStore(
    subscribe,
    () => (userId ? readDevice(userId) : EMPTY),
    () => EMPTY,
  );
}
