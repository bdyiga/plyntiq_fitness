import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router";
import { InfoLinks } from "../components/InfoPage";
import { TranslationExplorer } from "../components/TranslationExplorer";
import { ButtonLink, Wordmark } from "../components/ui";
import { GhostRace } from "../components/visuals";
import { formatValue, PERFORMANCE_METRICS, TRAINING_METRICS } from "../lib/metrics";
import { SAMPLE_ATHLETE } from "../lib/sample-athlete";

/*
 * Landing page, "Night blueprint" direction (docs/ui.md, Landing):
 * a navy hero with a faint grid and the ghost race, then graph-paper
 * sections for the linked charts and the explorer.
 */

const squat = TRAINING_METRICS.find((m) => m.id === "squat_e1rm")!;
const sprint = PERFORMANCE_METRICS.find((m) => m.id === "sprint_20m")!;
type Pts = ReturnType<typeof squat.series>;

const BEATS = [
  ["Log the lift", "M2 9v6M5 6.5v11M19 6.5v11M22 9v6M5 12h14"],
  ["Run the test", "M12 6a7.5 7.5 0 1 0 0 15 7.5 7.5 0 0 0 0-15zM12 13.5l3-3.5M10 2.5h4M12 2.5V6"],
  ["See what moved", "M3 17l5-5 4 3 8-9M3 21h18"],
] as const;

const GLYPHS = "abcdefghkmnopqrsuvwxyz0123456789";

/** Unscrambles `target` once on load. Shows it as-is under reduced motion. */
function useDecode(target: string) {
  const [text, setText] = useState(target);
  useEffect(() => {
    const mq = typeof window.matchMedia === "function" ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
    if (!mq || mq.matches) return;
    let frame = 0;
    const id = window.setInterval(() => {
      frame += 1;
      const shown = Math.floor(frame / 3);
      if (shown >= target.length) {
        setText(target);
        window.clearInterval(id);
        return;
      }
      setText(Array.from(target, (c, i) => (i < shown || c === "." ? c : GLYPHS[Math.floor(Math.random() * GLYPHS.length)]!)).join(""));
    }, 45);
    return () => window.clearInterval(id);
  }, [target]);
  return text;
}

export function LandingPage() {
  const decoded = useDecode("Decoded.");
  const { squatPts, sprintPts } = useMemo(() => ({ squatPts: squat.series(SAMPLE_ATHLETE), sprintPts: sprint.series(SAMPLE_ATHLETE) }), []);

  return (
    <div className="overflow-x-clip">
      <header className="night-grid relative isolate overflow-hidden bg-night text-night-ink">
        <Floodlights />
        <div className="mx-auto flex max-w-6xl items-center justify-between border-b border-night-line/25 px-4 py-5 sm:px-6">
          <Wordmark tone="night" />
          <nav aria-label="Account" className="flex items-center gap-2">
            <Link to="/login" className="min-h-11 content-center whitespace-nowrap rounded-xl px-3 text-sm font-semibold text-night-ink-2 hover:text-night-ink">Sign in</Link>
            <ButtonLink to="/register" variant="night" size="sm">Start Tracking</ButtonLink>
          </nav>
        </div>

        <div className="mx-auto grid max-w-6xl grid-cols-1 items-center gap-8 px-5 pb-12 pt-8 sm:px-6 lg:grid-cols-[1.05fr_1fr] lg:gap-14 lg:py-16">
          <div>
            <p className="text-sm font-bold text-night-line">For college athletes, 18+</p>
            <h1 className="mt-3 text-[clamp(2.6rem,13.5vw,5.75rem)] font-extrabold leading-[0.98] tracking-[-0.05em]">
              Your Training.
              <br />
              <span className="-ml-1.5 mt-1.5 inline-block rounded-[14px] bg-sand px-3.5 pb-2 text-on-sand">
                <span className="sr-only">Decoded.</span>
                <span aria-hidden="true" className="relative inline-block whitespace-nowrap">
                  <span className="invisible">Decoded.</span>
                  <span className="absolute inset-0">{decoded}</span>
                </span>
              </span>
            </h1>
            <ol className="mt-8 grid max-w-xl grid-cols-3 gap-2.5 border-t border-night-line/35 pt-4">
              {BEATS.map(([beat, d]) => (
                <li key={beat} className="grid gap-1.5 text-[15px] font-bold leading-tight sm:text-lg">
                  <svg viewBox="0 0 24 24" aria-hidden="true" className="h-[30px] w-[30px] text-night-line" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>
                  {beat}
                </li>
              ))}
            </ol>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <ButtonLink to="/register" variant="night" size="lg" arrow>Start Tracking</ButtonLink>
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
        <section aria-labelledby="linked-title" className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-16">
          <h2 id="linked-title" className="max-w-3xl text-4xl font-extrabold tracking-[-0.035em] sm:text-5xl">Point at a week. Both charts answer.</h2>
          <LinkedCharts squatPts={squatPts} sprintPts={sprintPts} />
        </section>

        <section id="explore" aria-labelledby="explore-title" className="mx-auto max-w-6xl scroll-mt-6 border-t border-accent-strong px-4 py-12 sm:px-6 sm:py-16">
          <h2 id="explore-title" className="max-w-3xl text-4xl font-extrabold tracking-[-0.035em] sm:text-5xl">Is it paying off?</h2>
          <p className="mt-2 font-semibold text-ink-2">Try it on a fictional athlete.</p>
          <div className="mt-6">
            <TranslationExplorer data={SAMPLE_ATHLETE} initialGoal="acceleration" demo />
          </div>
        </section>
      </div>

      <section className="night-grid bg-night text-night-ink">
        <div className="mx-auto flex max-w-6xl flex-col items-start gap-6 px-4 py-16 sm:px-6 md:flex-row md:items-center md:justify-between">
          <div>
            <h2 className="text-3xl font-extrabold tracking-tight sm:text-4xl">Train Smarter. Perform Better.</h2>
            <p className="mt-2 text-night-ink-2">For college athletes, 18 and over. A phone and a tape measure are enough to start.</p>
          </div>
          <ButtonLink to="/register" variant="night" size="lg" arrow>Start Tracking</ButtonLink>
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

type Pt = Pts[number];

const WEEKS = 12;

/** Two charts on one timeline; picking a week marks the latest value of each up to that week. */
function LinkedCharts({ squatPts, sprintPts }: { squatPts: Pts; sprintPts: Pts }) {
  const [week, setWeek] = useState(WEEKS - 1);
  const t0 = Math.min(squatPts[0]!.t, sprintPts[0]!.t);
  const t1 = Math.max(squatPts.at(-1)!.t, sprintPts.at(-1)!.t);
  const span = Math.max(t1 - t0, 1);
  const x = (t: number) => 20 + ((t - t0) / span) * 960;
  const scale = (pts: Pts, reversed: boolean) => {
    const vs = pts.map((p) => p.value);
    const lo = Math.min(...vs);
    const hi = Math.max(...vs);
    const r = hi - lo || 1;
    return (v: number) => (reversed ? 20 + ((v - lo) / r) * 140 : 160 - ((v - lo) / r) * 140);
  };
  const ySquat = scale(squatPts, false);
  const ySprint = scale(sprintPts, true); // faster is up
  const weekEnd = t0 + ((week + 1) / WEEKS) * span;
  const upTo = (pts: Pts) => [...pts].reverse().find((p) => p.t <= weekEnd) ?? pts[0]!;
  const sq = upTo(squatPts);
  const sp = upTo(sprintPts);
  const gx = x(Math.min(weekEnd, t1));

  const chart = (pts: Pts, y: (v: number) => number, at: Pt, dashed: boolean) => (
    <svg viewBox="0 0 1000 180" preserveAspectRatio="none" aria-hidden="true" className="block h-36 w-full sm:h-40">
      <line x1={gx} y1="0" x2={gx} y2="180" stroke="var(--p-night-line)" strokeDasharray="4 6" vectorEffect="non-scaling-stroke" />
      <polyline
        points={pts.map((p) => `${x(p.t).toFixed(1)},${y(p.value).toFixed(1)}`).join(" ")}
        fill="none"
        stroke={dashed ? "var(--p-night-line)" : "var(--p-sand)"}
        strokeWidth="3"
        strokeDasharray={dashed ? "10 6" : undefined}
        vectorEffect="non-scaling-stroke"
      />
      <line x1={x(at.t)} y1={y(at.value)} x2={x(at.t)} y2={y(at.value)} stroke="var(--p-sand)" strokeWidth="14" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );

  return (
    <div className="night-grid relative mt-8 rounded-3xl bg-night p-5 text-night-ink sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm font-bold text-night-ink-2">Estimated squat 1RM (kg)</p>
        <p aria-live="polite" className="tabular rounded-xl bg-sand px-3.5 py-2 text-sm font-extrabold text-on-sand">
          Week {week + 1}: squat {formatValue(sq.value, 1)} kg · 20 m {formatValue(sp.value, 2)} s
        </p>
      </div>
      {chart(squatPts, ySquat, sq, false)}
      <p className="mt-2 text-sm font-bold text-night-ink-2">20 m sprint (s, faster is up; last test before that week)</p>
      {chart(sprintPts, ySprint, sp, true)}
      <div className="mt-2 grid grid-cols-12 gap-0.5" role="group" aria-label="Pick a week">
        {Array.from({ length: WEEKS }, (_, i) => (
          <button
            key={i}
            type="button"
            aria-label={`Week ${i + 1}`}
            aria-pressed={week === i}
            onMouseEnter={() => setWeek(i)}
            onFocus={() => setWeek(i)}
            onClick={() => setWeek(i)}
            className={`min-h-11 rounded-lg text-xs font-bold focus:outline-none focus-visible:ring-2 focus-visible:ring-sand ${week === i ? "bg-sand text-on-sand" : "text-night-ink-2 hover:bg-night-ink/10"}`}
          >
            <span aria-hidden="true"><span className="hidden sm:inline">W</span>{i + 1}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
