import { useQuery } from "@tanstack/react-query";
import { api, ApiRequestError, canFallBack, queryKeys } from "./api";
import { lastAthlete, readDevice, rememberMe, signInRanOut } from "./device-store";

/** How long to wait for an answer when the phone has one to use instead. */
export const FALL_BACK_MS = 5000;

/**
 * Current athlete; `data` is null when signed out (401). With no signal, the
 * athlete who last used this phone, so the app still opens for logging. That
 * opens only what this phone already kept: the API checks every request.
 */
export function useMe() {
  return useQuery({
    queryKey: queryKeys.me,
    queryFn: async () => {
      const id = lastAthlete();
      const kept = id ? readDevice(id).offline.me : undefined;
      try {
        const me = await api.me(kept && FALL_BACK_MS);
        rememberMe(me);
        return me;
      } catch (err) {
        if (err instanceof ApiRequestError && err.status === 401) {
          signInRanOut();
          return null;
        }
        if (kept && canFallBack(err)) return kept;
        throw err;
      }
    },
    staleTime: 60_000,
    retry: false,
    networkMode: "always",
    refetchOnReconnect: "always",
  });
}
