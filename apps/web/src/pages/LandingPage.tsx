import { useMemo } from "react";
import { Link } from "react-router";
import { InfoLinks } from "../components/InfoPage";
import { TranslationExplorer } from "../components/TranslationExplorer";
import { ButtonLink, Wordmark } from "../components/ui";
import { GhostRace } from "../components/visuals";
import { PERFORMANCE_METRICS } from "../lib/metrics";
import { SAMPLE_ATHLETE } from "../lib/sample-athlete";

/*
 * Landing page, "Night blueprint" direction (docs/ui.md, Landing):
 * a navy hero with a faint grid and the ghost race, then one graph-paper
 * section with the explorer.
 */

const sprint = PERFORMANCE_METRICS.find((m) => m.id === "sprint_20m")!;

/** The hero's words. `mark` sits in the sand block. The page title and description in index.html say the same. */
const HERO = {
  before: "Is your training making you",
  mark: "better",
  after: "at your sport?",
  line: "Find out from your own lifts, sprints, jumps and conditioning.",
};

const BEATS = [
  ["Log the lift", "M2 9v6M5 6.5v11M19 6.5v11M22 9v6M5 12h14"],
  ["Run the test", "M12 6a7.5 7.5 0 1 0 0 15 7.5 7.5 0 0 0 0-15zM12 13.5l3-3.5M10 2.5h4M12 2.5V6"],
  ["See what moved", "M3 17l5-5 4 3 8-9M3 21h18"],
] as const;

export function LandingPage() {
  const sprintPts = useMemo(() => sprint.series(SAMPLE_ATHLETE), []);

  return (
    <div className="overflow-x-clip">
      <header className="night-grid relative isolate overflow-hidden bg-night text-night-ink">
        <Floodlights />
        <div className="mx-auto flex max-w-6xl items-center justify-between border-b border-night-line/25 px-4 py-5 sm:px-6">
          <Wordmark tone="night" />
          <nav aria-label="Account" className="flex items-center gap-2">
            <Link to="/login" className="min-h-11 content-center whitespace-nowrap rounded-xl px-3 text-sm font-semibold text-night-ink-2 hover:text-night-ink">Sign in</Link>
            <ButtonLink to="/register" variant="night" size="sm">Start tracking</ButtonLink>
          </nav>
        </div>

        <div className="mx-auto grid max-w-6xl grid-cols-1 items-center gap-8 px-5 pb-12 pt-8 sm:px-6 lg:grid-cols-[1.05fr_1fr] lg:gap-14 lg:py-16">
          <div>
            <p className="text-sm font-bold text-night-line">For college athletes, 18+</p>
            <h1 className="mt-3 text-balance text-[clamp(1.875rem,9.6vw,4.5rem)] font-extrabold leading-[1.16] tracking-[-0.045em] lg:text-[clamp(3.125rem,5vw,3.75rem)]">
              {HERO.before}{" "}
              <span className="inline-block rounded-[0.18em] bg-sand px-[0.18em] pb-[0.08em] leading-none text-on-sand">{HERO.mark}</span>{" "}
              {HERO.after}
            </h1>
            <p className="mt-4 max-w-xl text-lg font-medium leading-snug text-night-ink-2 sm:text-xl">{HERO.line}</p>
            <ol className="mt-8 grid max-w-xl grid-cols-3 gap-2.5 border-t border-night-line/35 pt-4">
              {BEATS.map(([beat, d]) => (
                <li key={beat} className="grid gap-1.5 text-[15px] font-bold leading-tight sm:text-lg">
                  <svg viewBox="0 0 24 24" aria-hidden="true" className="h-[30px] w-[30px] text-night-line" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>
                  {beat}
                </li>
              ))}
            </ol>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <ButtonLink to="/register" variant="night" size="lg" arrow>Start tracking</ButtonLink>
              <a href="#explore" className="min-h-11 content-center px-2 font-bold text-night-ink-2 underline-offset-4 hover:text-night-ink hover:underline">Explore Plyntiq</a>
            </div>
          </div>
          <div>
            <GhostRace first={sprintPts[0]!} last={sprintPts.at(-1)!} tone="night" />
            <p className="mt-1 text-sm text-night-ink-2">Numbers from a fictional athlete</p>
          </div>
        </div>
      </header>

      <div className="paper-grid bg-bg">
        {/* One demo, once: the race plays in the hero, the explorer here shows the charts. */}
        <section id="explore" aria-labelledby="explore-title" className="mx-auto max-w-6xl scroll-mt-6 px-4 py-12 sm:px-6 sm:py-16">
          <h2 id="explore-title" className="max-w-3xl text-4xl font-extrabold tracking-[-0.035em] sm:text-5xl">Is it paying off?</h2>
          <p className="mt-2 font-semibold text-ink-2">Try it on a fictional athlete.</p>
          <div className="mt-6">
            <TranslationExplorer data={SAMPLE_ATHLETE} initialGoal="acceleration" demo race={false} />
          </div>
        </section>
      </div>

      <section className="night-grid bg-night text-night-ink">
        <div className="mx-auto flex max-w-6xl flex-col items-start gap-6 px-4 py-16 sm:px-6 md:flex-row md:items-center md:justify-between">
          <div>
            <h2 className="text-3xl font-extrabold tracking-tight sm:text-4xl">Train smarter. Perform better.</h2>
            <p className="mt-2 text-night-ink-2">For college athletes, 18 and over. A phone and a tape measure are enough to start.</p>
          </div>
          <ButtonLink to="/register" variant="night" size="lg" arrow>Start tracking</ButtonLink>
        </div>
        <footer className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 border-t border-night-line/25 px-4 py-8 text-sm text-night-ink-2 sm:px-6">
          <Wordmark tone="night" />
          <p>Your data is yours: export or delete it any time.</p>
          <InfoLinks />
        </footer>
      </section>
    </div>
  );
}

/** Two soft floodlight beams; decoration only. */
function Floodlights() {
  return (
    <svg aria-hidden="true" viewBox="0 0 1280 760" preserveAspectRatio="xMidYMid slice" className="pointer-events-none absolute inset-0 -z-10 h-full w-full">
      <polygon points="0,0 130,0 330,760 -300,760" fill="var(--p-sand)" opacity="0.05" />
      <polygon points="1150,0 1280,0 1580,760 950,760" fill="var(--p-sand)" opacity="0.05" />
    </svg>
  );
}
