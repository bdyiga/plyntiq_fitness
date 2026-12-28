// Demo only: the real Plyntiq screens on an in-browser pretend server.
import { installMockFetch, demoState, onChange, openPendingDelete, openPendingLink, resetDemo, signInSampleAthlete } from "./mock-server";
installMockFetch();

import { QueryClientProvider } from "@tanstack/react-query";
import { StrictMode, useEffect, useState, type CSSProperties } from "react";
import { createRoot } from "react-dom/client";
import { createMemoryRouter, RouterProvider } from "react-router";
import "../src/index.css";
import { routes } from "../src/router";
import { createQueryClient } from "../src/lib/query-client";
import { startTheme } from "../src/lib/theme";

// Some preview frames block confirm(); in the demo every confirm is a yes.
window.confirm = () => true;
startTheme();

const queryClient = createQueryClient();
const router = createMemoryRouter(routes, { initialEntries: ["/"] });

function DemoBar() {
  const [, tick] = useState(0);
  useEffect(() => onChange(() => tick((n) => n + 1)), []);
  const state = demoState();
  const go = async (path: string) => {
    await queryClient.invalidateQueries();
    router.navigate(path);
  };
  // Inline styles: Tailwind only scans the app's own source files.
  const btn: CSSProperties = { background: "rgba(255,255,255,.15)", color: "#fff", border: 0, borderRadius: 6, padding: "8px 12px", fontSize: 13, fontWeight: 600, cursor: "pointer", minHeight: 36 };
  return (
    <div style={{ position: "fixed", left: 0, right: 0, bottom: 0, zIndex: 50, background: "#0f172a", color: "#fff", padding: "8px 12px", boxShadow: "0 -4px 12px rgba(0,0,0,.2)" }}>
      <div style={{ maxWidth: 768, margin: "0 auto", display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
        <p style={{ marginRight: "auto", fontSize: 13, color: "#cbd5e1" }}>
          {state.pendingLink
            ? "In the real app a link and a code arrive by email. Here, open the link or type any 6 digits."
            : state.pendingDelete
              ? "In the real app the deletion link arrives by email."
              : "Demo with sample data. Nothing leaves this browser, so use a made-up email."}
        </p>
        {state.pendingLink && (
          <button style={{ ...btn, background: "#a9c5d6", color: "#101a24" }} onClick={() => go(openPendingLink())}>
            Open the sign-in link
          </button>
        )}
        {state.pendingDelete && (
          <button style={{ ...btn, background: "#fca5a5", color: "#450a0a" }} onClick={() => { openPendingDelete(); queryClient.clear(); router.navigate("/"); }}>
            Open the deletion link
          </button>
        )}
        <button style={btn} onClick={() => { signInSampleAthlete(); go("/dashboard"); }}>Use sample athlete</button>
        {state.lastShareToken && (
          <button style={btn} onClick={() => go(`/share/${state.lastShareToken}`)}>Open coach view</button>
        )}
        <button style={btn} onClick={() => { resetDemo(); queryClient.clear(); router.navigate("/"); }}>Reset</button>
      </div>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <div style={{ paddingBottom: 110 }}>
        <RouterProvider router={router} />
      </div>
      <DemoBar />
    </QueryClientProvider>
  </StrictMode>,
);
