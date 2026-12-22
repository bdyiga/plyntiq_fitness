import type { ReactNode } from "react";
import { NavLink, Outlet } from "react-router";
import { Wordmark } from "./ui";

const icon = (d: ReactNode) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    {d}
  </svg>
);

const links = [
  { to: "/dashboard", label: "Dashboard", icon: icon(<><path d="M4 13h6V4H4zM14 20h6v-9h-6zM4 20h6v-3H4zM14 7h6V4h-6z" /></>) },
  { to: "/performance", label: "Translate", icon: icon(<><path d="M3 17l5-5 4 3 8-9" /><path d="M3 21h18" /></>) },
  { to: "/coach", label: "Coach", icon: icon(<><path d="M4 5h16v11H9l-5 4z" /><path d="M8 9h8M8 12h5" /></>) },
  { to: "/log", label: "Log", icon: icon(<><circle cx="12" cy="12" r="9" /><path d="M12 8v8M8 12h8" /></>) },
  { to: "/history", label: "History", icon: icon(<><path d="M12 7v5l3 2" /><circle cx="12" cy="12" r="9" /></>) },
  { to: "/settings", label: "Settings", icon: icon(<><circle cx="12" cy="12" r="3" /><path d="M19 12a7 7 0 0 0-.1-1.2l2-1.5-2-3.4-2.3 1a7 7 0 0 0-2.1-1.2L14 3h-4l-.5 2.7a7 7 0 0 0-2.1 1.2l-2.3-1-2 3.4 2 1.5a7 7 0 0 0 0 2.4l-2 1.5 2 3.4 2.3-1a7 7 0 0 0 2.1 1.2L10 21h4l.5-2.7a7 7 0 0 0 2.1-1.2l2.3 1 2-3.4-2-1.5c.1-.4.1-.8.1-1.2z" /></>) },
];

/**
 * Sidebar on desktop, bottom tab bar on phones (spec §14). The frame is a
 * night panel (navy in both themes, as on the landing page); the work area
 * is faint graph paper.
 */
export function AppLayout() {
  return (
    <div className="min-h-screen md:grid md:grid-cols-[232px_minmax(0,1fr)]">
      <aside className="night-grid sticky top-0 hidden h-screen flex-col bg-night px-4 py-6 text-night-ink md:flex">
        <Wordmark tone="night" className="px-2" />
        <nav aria-label="Main" className="mt-10">
          <ul className="space-y-1">
            {links.map((l) => (
              <li key={l.to}>
                <NavLink
                  to={l.to}
                  className={({ isActive }) =>
                    `flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-semibold transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-sand ${
                      isActive ? "bg-sand text-on-sand" : "text-night-ink-2 hover:bg-night-ink/10 hover:text-night-ink"
                    }`
                  }
                >
                  {l.icon}
                  {l.label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
        <p className="mt-auto border-t border-night-line/25 px-2 pt-4 text-xs font-bold uppercase tracking-[0.16em] text-night-line">Your Training. Decoded.</p>
      </aside>

      <header className="night-grid sticky top-0 z-30 flex items-center bg-night px-4 py-3 text-night-ink md:hidden">
        <Wordmark tone="night" />
      </header>

      <div className="paper-grid min-h-screen bg-bg">
        <main className="mx-auto w-full max-w-5xl px-4 pb-28 pt-6 sm:px-6 md:pb-12 md:pt-10">
          <Outlet />
        </main>
      </div>

      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-40 bg-night pb-[env(safe-area-inset-bottom)] md:hidden">
        <ul className="grid grid-cols-6">
          {links.map((l) => (
            <li key={l.to}>
              <NavLink
                to={l.to}
                className={({ isActive }) =>
                  `flex min-h-14 flex-col items-center justify-center gap-0.5 border-t-2 text-[10.5px] font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-sand ${
                    isActive ? "border-sand text-sand" : "border-transparent text-night-ink-2"
                  }`
                }
              >
                {l.icon}
                {l.label}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
