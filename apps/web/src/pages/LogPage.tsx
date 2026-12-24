import { useState, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router";
import { QUICK_LOGS, QuickLog, type QuickKind } from "../components/QuickLog";
import { PageHeader } from "../components/ui";
import { buildReadiness, useSportTests } from "../lib/readiness";
import { useMe } from "../lib/use-me";
import { useTrainingData } from "../lib/use-training-data";

const drawing = (d: string) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" className="h-[58px] w-[58px] text-sand" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d={d} />
  </svg>
);

const ICONS: Record<QuickKind, ReactNode> = {
  lift: drawing("M2 9v6M5 6.5v11M19 6.5v11M22 9v6M5 12h14"),
  sprint: drawing("M12 6a7.5 7.5 0 1 0 0 15 7.5 7.5 0 0 0 0-15zM12 13.5l3-3.5M10 2.5h4M12 2.5V6"),
  jump: drawing("M12 16V4M7 9l5-5 5 5M4 20.5h16"),
  conditioning: drawing("M2 12h5l2.5-6 4.5 12 2.5-6H22"),
};

const MORE = [
  { to: "/workouts/new", title: "Whole workout" },
  { to: "/assessments/camera", title: "Camera sprint" },
  { to: "/import", title: "Import past records" },
];

/** Four big tiles for one-handed logging between sets (spec §11), with the full forms below. */
export function LogPage() {
  const { data: me } = useMe();
  const { data, isError } = useTrainingData();
  const profile = me?.profile ?? null;
  const sportTests = useSportTests(profile?.primarySportId);
  // "/log?open=sprint" goes straight to that sheet, as the next step on Home does.
  const [params] = useSearchParams();
  const asked = params.get("open");
  const [open, setOpen] = useState<QuickKind | null>(asked && asked in QUICK_LOGS ? (asked as QuickKind) : null);
  const before = profile && data && sportTests.data ? buildReadiness(profile, data.assessments, sportTests.data, data.today).score : null;

  return (
    <div className="space-y-4">
      <PageHeader title="Log it" />
      <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {(Object.keys(QUICK_LOGS) as QuickKind[]).map((k) => (
          <li key={k}>
            <button
              type="button"
              onClick={() => setOpen(k)}
              className="night-grid grid min-h-[150px] w-full content-between rounded-[22px] bg-night px-3.5 py-[18px] text-left text-lg font-extrabold text-night-ink transition-transform duration-150 active:scale-[0.98] focus:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-bg"
            >
              {ICONS[k]}
              {QUICK_LOGS[k].title}
            </button>
          </li>
        ))}
      </ul>
      <ul className="divide-y divide-line overflow-hidden rounded-[22px] border border-line bg-surface">
        {MORE.map((m) => (
          <li key={m.to}>
            <Link to={m.to} className="flex min-h-14 items-center justify-between px-[18px] font-bold hover:bg-surface-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent">
              {m.title}
              <span aria-hidden="true">→</span>
            </Link>
          </li>
        ))}
      </ul>
      {/* Opened by a link, the sheet waits for the last result so it can start from it. */}
      {open && profile && (data || isError || !asked) && <QuickLog key={open} kind={open} data={data} unit={profile.preferredWeightUnit} before={before} onClose={() => setOpen(null)} />}
    </div>
  );
}
