import { QueryClient } from "@tanstack/react-query";
import { UnreachableError } from "./api";

/**
 * Requests always go out, even when the browser says it is offline: that flag
 * is often wrong, and a paused request would leave a screen loading forever.
 * With no answer, screens say so at once or use what the phone kept.
 */
export const createQueryClient = () =>
  new QueryClient({
    defaultOptions: {
      queries: {
        networkMode: "always",
        refetchOnReconnect: true,
        retry: (failures, err) => failures < 3 && !(err instanceof UnreachableError),
      },
      mutations: { networkMode: "always" },
    },
  });
