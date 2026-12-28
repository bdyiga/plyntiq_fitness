import { QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider } from "react-router";
import "./index.css";
import { router } from "./router";
import { startOffline } from "./lib/app-update";
import { finishDeletion } from "./lib/leaving";
import { createQueryClient } from "./lib/query-client";
import { startTheme } from "./lib/theme";

startTheme();
finishDeletion();
if (import.meta.env.PROD) {
  let path = window.location.pathname;
  startOffline((changed) =>
    router.subscribe(({ location, navigation }) => {
      if (navigation.state !== "idle" || location.pathname === path) return;
      path = location.pathname;
      changed();
    }),
  );
}

const queryClient = createQueryClient();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
);
