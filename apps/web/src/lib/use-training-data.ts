import type { Page } from "@plyntiq/shared";
import { useQuery } from "@tanstack/react-query";
import { api, queryKeys } from "./api";
import { localToday } from "./format";
import type { TrainingData } from "./metrics";
import { useMe } from "./use-me";

/** Reads every page of a list endpoint (100 at a time). */
async function all<T>(fetchPage: (p: { limit: number; cursor?: string }) => Promise<Page<T>>): Promise<T[]> {
  const out: T[] = [];
  let cursor: string | undefined;
  for (let i = 0; i < 50; i++) {
    const page = await fetchPage({ limit: 100, ...(cursor ? { cursor } : {}) });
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
        all(api.workouts),
        all(api.assessments),
        all(api.conditioningList),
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
