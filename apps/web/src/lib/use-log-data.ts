import type { WorkoutDto } from "@plyntiq/shared";
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { api, canFallBack, queryKeys } from "./api";
import { keepOffline, readDevice, useDevice, type DeviceRecord } from "./device-store";
import { FALL_BACK_MS } from "./use-me";

/** Enough to find a few different sessions and the last weight on most exercises, in one small request. */
const RECENT = 30;

/** The API's answer, kept on the phone for next time, or the kept one when the API can't be reached. */
async function keptOr<K extends "exercises" | "recent">(userId: string, key: K, fetch: (ms?: number) => Promise<NonNullable<DeviceRecord["offline"][K]>>) {
  const kept = readDevice(userId).offline[key];
  try {
    const fresh = await fetch(kept && FALL_BACK_MS);
    keepOffline(userId, { [key]: fresh });
    return fresh;
  } catch (err) {
    if (kept && canFallBack(err)) return kept as NonNullable<DeviceRecord["offline"][K]>;
    throw err;
  }
}

export function useExercises(userId: string) {
  return useQuery({
    queryKey: queryKeys.exercises,
    queryFn: () => keptOr(userId, "exercises", api.exercises),
    networkMode: "always",
  });
}

/** Recent workouts, newest first, with the ones still waiting on the phone on top. */
export function useRecentWorkouts(userId: string) {
  const query = useQuery({
    queryKey: [...queryKeys.workouts, "recent"],
    queryFn: () => keptOr(userId, "recent", async (ms) => (await api.workouts({ limit: RECENT }, ms)).items),
    networkMode: "always",
  });
  const { waiting } = useDevice(userId);
  const data = useMemo(() => {
    if (!query.data) return undefined;
    const removed = new Set(waiting.map((w) => (w.kind === "remove" ? w.id : w.input.id)));
    const mine = waiting.flatMap((w) => (w.kind === "save" && !w.refused ? [asWorkout(w)] : [])).reverse();
    return [...mine, ...query.data.filter((w) => !removed.has(w.id))].sort((a, b) => b.workoutDate.localeCompare(a.workoutDate));
  }, [query.data, waiting]);
  return { ...query, data };
}

/** A waiting workout in the shape the API will give it. */
function asWorkout({ input, draft }: Extract<DeviceRecord["waiting"][number], { kind: "save" }>): WorkoutDto {
  const names = new Map(draft.exercises.map((e) => [e.exerciseId, e.name]));
  return {
    id: input.id,
    workoutDate: input.workoutDate,
    notes: input.notes,
    createdAt: "",
    updatedAt: "",
    sets: input.sets.map((s, setIndex) => ({ ...s, id: `${input.id}-${setIndex}`, setIndex, exerciseName: names.get(s.exerciseId) ?? "", loadKg: 0 })),
  };
}

