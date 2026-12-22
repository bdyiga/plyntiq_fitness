import type { Page } from "@plyntiq/shared";
import { useQuery } from "@tanstack/react-query";
import { api, queryKeys } from "./api";
import { localToday } from "./format";
import type { TrainingData } from "./metrics";
import { useMe } from "./use-me";

/**
 * Reads every page of a list endpoint, 50 at a time: a page of 50 workouts
 * stays well inside the Workers Free CPU budget (about 4 ms measured; 100 took
 * up to 8 of the 10 allowed).
 */
export async function fetchAllPages<T>(fetchPage: (p: { limit: number; cursor?: string }) => Promise<Page<T>>): Promise<T[]> {
  const out: T[] = [];
  let cursor: string | undefined;
  for (let i = 0; i < 200; i++) {
    const page = await fetchPage({ limit: 50, ...(cursor ? { cursor } : {}) });
    out.push(...page.items);
    if (!page.nextCursor) break;
    cursor = page.nextCursor;
  }
  return out;
}

/** The signed-in athlete's full training history, for the analytics screens. */
export function useTrainingData() {
  const { data: me } = useMe();
  return useQuery({
    queryKey: [...queryKeys.workouts, "analytics"],
    enabled: !!me?.profile,
    queryFn: async (): Promise<TrainingData> => {
      const [workouts, assessments, conditioning, exercises] = await Promise.all([
        fetchAllPages(api.workouts),
        fetchAllPages(api.assessments),
        fetchAllPages(api.conditioningList),
        api.exercises(),
      ]);
      return {
        workouts,
        assessments,
        conditioning,
        exercises,
        weightUnit: me?.profile?.preferredWeightUnit ?? "kg",
        today: localToday(),
      };
    },
  });
}
