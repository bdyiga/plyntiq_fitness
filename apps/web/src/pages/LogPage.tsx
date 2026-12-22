import { Link } from "react-router";
import { PageHeader } from "../components/ui";

const ITEMS = [
  { to: "/workouts/new", title: "Strength workout", text: "Sets, reps and load. Repeat your last workout in one tap." },
  { to: "/conditioning/new", title: "Conditioning", text: "Runs, sprints and intervals with session RPE." },
  { to: "/assessments/new", title: "Sprint or jump test", text: "20 m sprint or vertical jump, with how it was measured." },
  { to: "/assessments/camera", title: "Camera sprint", text: "Film a 20 m sprint and mark the start and finish frames." },
];

/** One-handed starting point for logging between sets (spec §11). */
export function LogPage() {
  return (
    <div className="space-y-6">
      <PageHeader title="Log" />
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {ITEMS.map((i) => (
          <li key={i.to}>
            <Link
              to={i.to}
              className="flex flex-col gap-1.5 rounded-2xl bg-accent p-5 sm:min-h-32 sm:justify-between text-on-accent transition-transform duration-150 active:scale-[0.98] focus:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-bg"
            >
              <span className="text-xl font-bold">{i.title}</span>
              <span className="text-sm opacity-90">{i.text}</span>
            </Link>
          </li>
        ))}
      </ul>
      <Link
        to="/import"
        className="flex min-h-14 items-center justify-between rounded-2xl border border-line bg-surface px-5 py-4 transition-colors duration-150 hover:bg-surface-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        <span>
          <span className="block font-semibold">Import past records</span>
          <span className="block text-sm text-ink-2">Bring in history from a spreadsheet (CSV).</span>
        </span>
        <span aria-hidden="true">→</span>
      </Link>
    </div>
  );
}
