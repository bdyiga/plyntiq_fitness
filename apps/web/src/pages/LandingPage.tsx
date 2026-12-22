import { compareTrainingAndPerformance } from "@plyntiq/analytics";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { TranslationExplorer } from "../components/TranslationExplorer";
import { ButtonLink, Wordmark } from "../components/ui";
import { formatValue, metaFor, PERFORMANCE_METRICS, shortDate, TRAINING_METRICS } from "../lib/metrics";
import { SAMPLE_ATHLETE } from "../lib/sample-athlete";

/*
 * Landing page, "Night blueprint" direction (docs/ui.md, Landing):
 * a navy hero with a faint grid, a drawn pitch and callout cards, then
 * graph-paper sections for the ghost race, linked charts and the explorer.
 */

const squat = TRAINING_METRICS.find((m) => m.id === "squat_e1rm")!;
const sprint = PERFORMANCE_METRICS.find((m) => m.id === "sprint_20m")!;
type Pts = ReturnType<typeof squat.series>;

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
  const { squatPts, sprintPts, insight } = useMemo(() => {
    const squatPts = squat.series(SAMPLE_ATHLETE);
    const sprintPts = sprint.series(SAMPLE_ATHLETE);
    return {
      squatPts,
      sprintPts,
      insight: compareTrainingAndPerformance(squatPts, sprintPts, metaFor(squat, SAMPLE_ATHLETE), metaFor(sprint, SAMPLE_ATHLETE)),
    };
  }, []);
  const squatFirst = squatPts[0]!;
  const squatLast = squatPts.at(-1)!;
  const sprintFirst = sprintPts[0]!;
  const sprintLast = sprintPts.at(-1)!;

  return (
    <div className="overflow-x-clip">
      <header className="night-grid relative isolate overflow-hidden bg-night text-night-ink">
        <Floodlights />
        <div className="mx-auto flex max-w-6xl items-center justify-between border-b border-night-line/25 px-4 py-5 sm:px-6">
          <Wordmark tone="night" />
          <nav aria-label="Account" className="flex items-center gap-2">
            <Link to="/login" className="min-h-11 content-center rounded-xl px-3 text-sm font-semibold text-night-ink-2 hover:text-night-ink">Sign in</Link>
            <ButtonLink to="/register" variant="night" size="sm">Start Tracking</ButtonLink>
          </nav>
        </div>

        <div className="mx-auto grid max-w-6xl items-center gap-10 px-4 pb-14 pt-10 sm:px-6 lg:grid-cols-[1.05fr_1fr] lg:pt-14">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-night-line">Fig. 01 · For college athletes, 18+</p>
            <h1 className="mt-4 text-[clamp(3rem,8vw,5.25rem)] font-extrabold leading-[0.96] tracking-[-0.04em]">
              Your Training.
              <br />
              <span className="mt-2 inline-block rounded-xl bg-sand px-3.5 pb-1.5 text-on-sand -ml-3.5">
                <span className="sr-only">Decoded.</span>
                <span aria-hidden="true" className="relative inline-block whitespace-nowrap">
                  <span className="invisible">Decoded.</span>
                  <span className="absolute inset-0">{decoded}</span>
                </span>
              </span>
            </h1>
            <ol className="mt-8 grid grid-cols-3 border-t border-night-line/35">
              {["Log the lift.", "Run the test.", "See what moved."].map((beat, i) => (
                <li key={beat} className={`pt-4 ${i ? "border-l border-night-line/35 pl-4" : "pr-4"}`}>
                  <p className="tabular text-xs font-bold text-night-line">0{i + 1}</p>
                  <p className="mt-1 text-base font-bold sm:text-lg">{beat}</p>
                </li>
              ))}
            </ol>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
              <ButtonLink to="/register" variant="night" size="lg" arrow>Start Tracking</ButtonLink>
              <a href="#explore" className="min-h-11 content-center px-2 font-bold text-night-ink-2 underline-offset-4 hover:text-night-ink hover:underline">Explore Plyntiq</a>
            </div>
          </div>

          <div className="relative grid gap-3 sm:grid-cols-2 xl:block xl:h-[480px]">
            <PitchLines />
            <NightCard className="float-in xl:absolute xl:left-0 xl:top-8 xl:w-60" label="A · Strength">
              <p className="tabular mt-1.5 text-4xl font-extrabold tracking-tight">{formatValue(squatLast.value, 1)} kg</p>
              <p className="mt-1 text-sm text-night-ink-2">Est. squat 1RM, from {formatValue(squatFirst.value, 1)} kg</p>
            </NightCard>
            <div className="float-in rounded-[20px] bg-sand p-4 text-on-sand [animation-delay:150ms] xl:absolute xl:right-0 xl:top-28 xl:w-60">
              <p className="text-xs font-bold tracking-[0.12em] text-on-sand-2">B · 20 M SPRINT</p>
              <p className="tabular mt-1.5 text-4xl font-extrabold tracking-tight">{formatValue(sprintLast.value, 2)} s</p>
              <p className="tabular mt-2 border-t border-dashed border-on-sand-2 pt-2 text-sm">
                From {formatValue(sprintFirst.value, 2)} s on {shortDate(sprintFirst.date)}
              </p>
            </div>
            <NightCard className="float-in [animation-delay:300ms] sm:col-span-2 xl:absolute xl:bottom-0 xl:left-5 xl:w-[340px]" label="C · Plyntiq read">
              <p className="mt-1.5 text-[15px] leading-relaxed">{insight.summary}</p>
            </NightCard>
          </div>
        </div>
        <p className="mx-auto max-w-6xl px-4 pb-5 text-xs text-night-ink-2 sm:px-6">Numbers from a fictional athlete.</p>
      </header>

      <div className="paper-grid bg-bg">
        <section aria-labelledby="race-title" className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-20">
          <div className="flex flex-wrap items-end justify-between gap-6">
            <div>
              <FigLabel n={2}>Ghost race</FigLabel>
              <h2 id="race-title" className="mt-2 text-4xl font-extrabold tracking-[-0.035em] sm:text-6xl">Race your old self.</h2>
              <p className="mt-3 max-w-xl text-lg text-ink-2">Your first sprint runs as a ghost beside your latest, at real speed, so progress you can't feel becomes something you can see.</p>
            </div>
            <p className="rounded-2xl border border-accent-strong bg-surface px-4 py-3 text-xl font-extrabold">
              Latest wins by <span className="tabular">{formatValue(sprintFirst.value - sprintLast.value, 2)} s</span>
            </p>
          </div>
          <GhostRace first={sprintFirst} last={sprintLast} />
        </section>

        <section aria-labelledby="linked-title" className="mx-auto max-w-6xl border-t border-accent-strong px-4 py-16 sm:px-6">
          <FigLabel n={3}>Linked charts</FigLabel>
          <h2 id="linked-title" className="mt-2 max-w-3xl text-4xl font-extrabold tracking-[-0.035em] sm:text-5xl">Point at a week. Both charts answer.</h2>
          <LinkedCharts squatPts={squatPts} sprintPts={sprintPts} />
        </section>

        <section id="explore" aria-labelledby="explore-title" className="mx-auto max-w-6xl scroll-mt-6 border-t border-accent-strong px-4 py-16 sm:px-6 sm:py-20">
          <FigLabel n={4}>Interactive demo · fictional athlete, no real records</FigLabel>
          <h2 id="explore-title" className="mt-2 max-w-3xl text-3xl font-extrabold tracking-tight sm:text-5xl">How is the training translating into performance?</h2>
          <p className="mt-4 max-w-2xl text-ink-2">Pick a goal, a training metric and a test, change the period, and tap any point. This is the same explorer athletes use on their own data.</p>
          <div className="mt-10">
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
        </footer>
      </section>
    </div>
  );
}

function FigLabel({ n, children }: { n: number; children: ReactNode }) {
  return (
    <p className="text-xs font-bold uppercase tracking-[0.2em] text-ink-2">
      Fig. 0{n} · {children}
    </p>
  );
}

function NightCard({ label, className = "", children }: { label: string; className?: string; children: ReactNode }) {
  return (
    <div className={`rounded-[20px] border border-night-ink/20 bg-night-ink/[0.08] p-4 backdrop-blur-md ${className}`}>
      <p className="text-xs font-bold uppercase tracking-[0.12em] text-night-line">{label}</p>
      {children}
    </div>
  );
}

/** Two soft floodlight beams; decoration only. */
function Floodlights() {
  return (
    <svg aria-hidden="true" viewBox="0 0 1280 760" preserveAspectRatio="xMidYMid slice" className="pointer-events-none absolute inset-0 -z-10 h-full w-full">
      <polygon points="120,0 250,0 760,760 -200,760" fill="var(--p-sand)" opacity="0.05" />
      <polygon points="1030,0 1160,0 1480,760 560,760" fill="var(--p-sand)" opacity="0.05" />
    </svg>
  );
}

/** Original drawing: a rugby pitch seen from the try line, with callout lines to cards A, B and C. */
function PitchLines() {
  return (
    <svg aria-hidden="true" viewBox="0 0 560 480" className="pointer-events-none absolute inset-0 hidden h-full w-full xl:block">
      <g fill="none" stroke="var(--p-night-line)" strokeWidth="1.4" opacity="0.55">
        <path d="M40 460 L200 80 M520 460 L360 80" />
        <path d="M40 460 H520 M86 350 H474 M128 250 H432 M162 170 H398 M200 80 H360" />
        <path d="M65 400 H495 M145 210 H415" strokeDasharray="6 8" />
        <path d="M266 80 V34 M294 80 V34 M266 66 H294" strokeWidth="2.4" />
      </g>
      <g fill="none" stroke="var(--p-sand)" strokeWidth="1.2">
        <path d="M150 128 L196 128 L240 250" />
        <path d="M440 300 L440 340 L380 400" />
        <path d="M120 372 L150 350" />
        <circle cx="240" cy="250" r="5" fill="var(--p-sand)" />
        <circle cx="380" cy="400" r="5" fill="var(--p-sand)" />
        <circle cx="150" cy="350" r="5" fill="var(--p-sand)" />
      </g>
    </svg>
  );
}

type Pt = Pts[number];

/** Latest and first sprint, raced at their real times (the ghost is the first test). */
function GhostRace({ first, last }: { first: Pt; last: Pt }) {
  const cycle = first.value + 1.2;
  const pct = (s: number) => ((s / cycle) * 100).toFixed(1);
  const lanes = [
    { key: "you", name: `Latest · ${shortDate(last.date)}`, time: last.value, ghost: false },
    { key: "ghost", name: `First · ${shortDate(first.date)}`, time: first.value, ghost: true },
  ];
  return (
    <div className="mt-9 space-y-3.5" role="img" aria-label={`Latest 20 m sprint ${formatValue(last.value, 2)} s against the first, ${formatValue(first.value, 2)} s`}>
      <style>{lanes.map((l) => `@keyframes pq-race-${l.key}{0%{width:0}${pct(l.time)}%,100%{width:100%}}`).join("")}</style>
      {lanes.map((l) => (
        <div key={l.key} className="grid grid-cols-[minmax(0,7.5rem)_minmax(0,1fr)_4.5rem] items-center gap-3 sm:grid-cols-[10.5rem_minmax(0,1fr)_5rem] sm:gap-4">
          <p className={`text-sm font-bold sm:text-base ${l.ghost ? "text-ink-2" : ""}`}>{l.name}</p>
          <div className="h-11 rounded-full" style={{ background: "var(--p-lane)" }}>
            <div
              className={`race-bar flex h-full w-full items-center justify-end rounded-full ${l.ghost ? "border-2 border-dashed" : ""}`}
              style={{
                animation: `pq-race-${l.key} ${cycle}s cubic-bezier(.35,0,.25,1) infinite`,
                background: l.ghost ? undefined : "var(--p-runner)",
                borderColor: l.ghost ? "var(--p-ghost)" : undefined,
              }}
            >
              <span className="mr-3.5 h-3.5 w-3.5 rounded-full" style={{ background: l.ghost ? "var(--p-ghost)" : "var(--p-bg)" }} />
            </div>
          </div>
          <p className={`tabular text-lg font-extrabold ${l.ghost ? "text-ink-2" : ""}`}>{formatValue(l.time, 2)} s</p>
        </div>
      ))}
      <div className="grid grid-cols-[minmax(0,7.5rem)_minmax(0,1fr)_4.5rem] gap-3 text-xs text-ink-2 sm:grid-cols-[10.5rem_minmax(0,1fr)_5rem] sm:gap-4">
        <span />
        <div className="flex justify-between"><span>Start</span><span>10 m</span><span>20 m finish</span></div>
        <span />
      </div>
    </div>
  );
}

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
            <span aria-hidden="true">W{i + 1}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
