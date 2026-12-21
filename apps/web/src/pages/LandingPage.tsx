import { compareTrainingAndPerformance } from "@plyntiq/analytics";
import { useEffect, useMemo, useRef, type ReactNode } from "react";
import { Link } from "react-router";
import { Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { TranslationExplorer } from "../components/TranslationExplorer";
import { Wordmark } from "../components/ui";
import { formatValue, metaFor, PERFORMANCE_METRICS, shortDate, TRAINING_METRICS } from "../lib/metrics";
import { SAMPLE_ATHLETE } from "../lib/sample-athlete";

const cta =
  "inline-flex min-h-12 items-center justify-center rounded-xl px-6 font-semibold transition-[background-color,transform] duration-150 active:scale-[0.98] focus:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-bg";

/** Adds .is-visible when an element scrolls into view (CSS keeps it static under reduced motion). */
function useReveal() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = ref.current;
    if (!root || !("IntersectionObserver" in window)) {
      root?.querySelectorAll(".reveal").forEach((el) => el.classList.add("is-visible"));
      return;
    }
    const io = new IntersectionObserver(
      (entries) => entries.forEach((e) => e.isIntersecting && (e.target.classList.add("is-visible"), io.unobserve(e.target))),
      { threshold: 0.2 },
    );
    root.querySelectorAll(".reveal").forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);
  return ref;
}

const squat = TRAINING_METRICS.find((m) => m.id === "squat_e1rm")!;
const sprint = PERFORMANCE_METRICS.find((m) => m.id === "sprint_20m")!;

export function LandingPage() {
  const ref = useReveal();
  const { squatPts, sprintPts, insight } = useMemo(() => {
    const squatPts = squat.series(SAMPLE_ATHLETE);
    const sprintPts = sprint.series(SAMPLE_ATHLETE);
    return {
      squatPts,
      sprintPts,
      insight: compareTrainingAndPerformance(squatPts, sprintPts, metaFor(squat, SAMPLE_ATHLETE), metaFor(sprint, SAMPLE_ATHLETE)),
    };
  }, []);

  return (
    <div ref={ref} className="overflow-x-clip">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-4 py-5 sm:px-6">
        <Wordmark />
        <nav aria-label="Account" className="flex items-center gap-2">
          <Link to="/login" className="min-h-11 content-center rounded-xl px-3 text-sm font-semibold text-ink-2 hover:text-ink">Sign in</Link>
          <Link to="/register" className={`${cta} min-h-11 bg-accent px-4 text-sm text-on-accent hover:bg-accent-strong`}>Start Tracking</Link>
        </nav>
      </header>

      {/* Hero */}
      <section className="relative isolate mx-auto grid max-w-6xl items-center gap-10 px-4 pb-16 pt-6 sm:px-6 lg:grid-cols-[1.05fr_1fr] lg:pt-12">
        <TrackLines />
        <div className="relative">
          <h1 className="text-[clamp(3rem,9vw,6.25rem)] font-extrabold leading-[0.95] tracking-[-0.035em]">
            Your Training.
            <br />
            <span className="text-accent">Decoded.</span>
          </h1>
          <p className="mt-6 max-w-xl text-lg text-ink-2 sm:text-xl">
            Discover how the work you put in translates into measurable athletic performance.
          </p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <Link to="/register" className={`${cta} bg-accent text-on-accent hover:bg-accent-strong`}>Start Tracking</Link>
            <a href="#explore" className={`${cta} border border-line-strong bg-surface text-ink hover:bg-surface-2`}>Explore Plyntiq</a>
          </div>
          <p className="mt-6 text-sm text-ink-2">Train Smarter. Perform Better.</p>
        </div>
        <HeroPreview squatPts={squatPts} sprintPts={sprintPts} summary={insight.summary} />
      </section>

      {/* Scroll story */}
      <section aria-labelledby="how" className="border-y border-line bg-surface">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-24">
          <h2 id="how" className="max-w-2xl text-3xl font-bold tracking-tight sm:text-5xl">From the gym floor to the field, one thread.</h2>
          <ol className="mt-12 grid gap-x-10 gap-y-14 md:grid-cols-2">
            <Step n={1} title="Set a development goal">
              <div className="flex flex-wrap gap-2">
                {["Improve acceleration", "Build maximal strength", "Increase lower-body power"].map((g, i) => (
                  <span key={g} className={`rounded-full px-3 py-1.5 text-sm font-semibold ${i === 0 ? "bg-accent text-on-accent" : "bg-surface-2 text-ink-2"}`}>{g}</span>
                ))}
              </div>
            </Step>
            <Step n={2} title="Record your gym training">
              <ul className="tabular divide-y divide-line rounded-xl border border-line text-sm">
                {[["Back squat", "5 × 105 kg"], ["Back squat", "5 × 105 kg"], ["Romanian deadlift", "8 × 80 kg"]].map(([e, s], i) => (
                  <li key={i} className="flex justify-between px-3 py-2"><span>{e}</span><span className="font-semibold">{s}</span></li>
                ))}
              </ul>
            </Step>
            <Step n={3} title="Test, and see what changed">
              <p className="tabular text-4xl font-extrabold tracking-tight">
                {formatValue(sprintPts.at(-1)!.value, 2)} s <span className="text-base font-semibold text-up">▲ from {formatValue(sprintPts[0]!.value, 2)} s</span>
              </p>
              <p className="text-sm text-ink-2">20 m sprint, fictional athlete</p>
            </Step>
            <Step n={4} title="Plyntiq lines the trends up">
              <MiniPair squatPts={squatPts} sprintPts={sprintPts} />
            </Step>
            <Step n={5} title="Your coach explains it in plain words">
              <p className="rounded-xl bg-surface-2 p-4 text-sm">{insight.summary}</p>
              <p className="mt-2 text-xs text-ink-2">Calculated from the logs. It never claims one change caused another.</p>
            </Step>
            <Step n={6} title="Explore it yourself">
              <a href="#explore" className={`${cta} bg-accent text-on-accent hover:bg-accent-strong`}>Try the explorer</a>
            </Step>
          </ol>
        </div>
      </section>

      {/* Interactive demo */}
      <section id="explore" aria-labelledby="explore-title" className="mx-auto max-w-6xl scroll-mt-6 px-4 py-16 sm:px-6 sm:py-24">
        <p className="text-sm font-semibold text-ink-2">Interactive demo · fictional athlete, no real records</p>
        <h2 id="explore-title" className="mt-2 max-w-3xl text-3xl font-bold tracking-tight sm:text-5xl">How is the training translating into performance?</h2>
        <p className="mt-4 max-w-2xl text-ink-2">Pick a goal, a training metric and a test, change the period, and tap any point. This is the same explorer athletes use on their own data.</p>
        <div className="mt-10">
          <TranslationExplorer data={SAMPLE_ATHLETE} initialGoal="acceleration" demo />
        </div>
      </section>

      <section className="bg-accent text-on-accent">
        <div className="mx-auto flex max-w-6xl flex-col items-start gap-6 px-4 py-16 sm:px-6 md:flex-row md:items-center md:justify-between">
          <div>
            <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">Train Smarter. Perform Better.</h2>
            <p className="mt-2 opacity-90">For college athletes, 18 and over. A phone and a tape measure are enough to start.</p>
          </div>
          <Link to="/register" className={`${cta} bg-bg text-ink hover:bg-surface`}>Start Tracking</Link>
        </div>
      </section>

      <footer className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-8 text-sm text-ink-2 sm:px-6">
        <Wordmark />
        <p>Your data is yours: export or delete it any time.</p>
      </footer>
    </div>
  );
}

function Step({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <li className="reveal">
      <p className="tabular text-sm font-bold text-accent">Step {n}</p>
      <h3 className="mt-1 text-xl font-bold tracking-tight sm:text-2xl">{title}</h3>
      <div className="mt-4">{children}</div>
    </li>
  );
}

type Pts = ReturnType<typeof squat.series>;

function HeroPreview({ squatPts, sprintPts, summary }: { squatPts: Pts; sprintPts: Pts; summary: string }) {
  const first = squatPts[0]!;
  const last = squatPts.at(-1)!;
  return (
    <figure className="relative m-0 rounded-3xl border border-line bg-surface p-5 shadow-[0_30px_80px_-40px_rgba(16,26,36,0.45)] sm:p-6">
      <figcaption className="flex items-center justify-between text-xs font-semibold text-ink-2">
        <span>Performance Translation</span>
        <span>Fictional athlete · 12 weeks</span>
      </figcaption>
      <div className="mt-4 grid grid-cols-2 gap-3">
        <Stat label="Estimated squat 1RM" value={`${formatValue(last.value, 1)} kg`} sub={`from ${formatValue(first.value, 1)} kg`} />
        <Stat label="20 m sprint" value={`${formatValue(sprintPts.at(-1)!.value, 2)} s`} sub={`from ${formatValue(sprintPts[0]!.value, 2)} s`} />
      </div>
      <MiniPair squatPts={squatPts} sprintPts={sprintPts} />
      <p className="mt-3 rounded-xl bg-surface-2 p-3 text-sm">{summary}</p>
    </figure>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="rounded-2xl bg-surface-2 p-3">
      <p className="text-xs font-semibold text-ink-2">{label}</p>
      <p className="tabular mt-1 text-2xl font-extrabold tracking-tight">{value}</p>
      <p className="tabular text-xs text-ink-2">{sub}</p>
    </div>
  );
}

function MiniPair({ squatPts, sprintPts }: { squatPts: Pts; sprintPts: Pts }) {
  const domain: [number, number] = [Math.min(squatPts[0]!.t, sprintPts[0]!.t), Math.max(squatPts.at(-1)!.t, sprintPts.at(-1)!.t)];
  const chart = (pts: Pts, name: string, unit: string, d: number, reversed: boolean) => (
    <div className="h-24" role="img" aria-label={`${name}: ${pts.map((p) => `${shortDate(p.date)} ${formatValue(p.value, d)} ${unit}`).join(", ")}`}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={pts.map((p) => ({ t: p.t, v: Number(p.value.toFixed(d)), date: p.date }))} syncId={`mini-${name}`} margin={{ top: 8, right: 6, bottom: 0, left: 6 }}>
          <XAxis dataKey="t" type="number" domain={domain} hide />
          <YAxis domain={["auto", "auto"]} hide reversed={reversed} />
          <Tooltip
            content={({ active, payload }) => {
              const p = active ? (payload?.[0]?.payload as { v: number; date: string } | undefined) : undefined;
              return p ? <div className="tabular rounded-lg border border-line bg-surface px-2 py-1 text-xs">{shortDate(p.date)}: {p.v} {unit}</div> : null;
            }}
          />
          <Line type="monotone" dataKey="v" stroke="var(--p-accent)" strokeWidth={2.5} dot={false} isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
  return (
    <div className="mt-4 space-y-1">
      <p className="text-xs font-semibold text-ink-2">Estimated squat 1RM (kg)</p>
      {chart(squatPts, "Estimated squat 1RM", "kg", 1, false)}
      <p className="text-xs font-semibold text-ink-2">20 m sprint (s, faster is up)</p>
      {chart(sprintPts, "20 m sprint", "s", 2, true)}
    </div>
  );
}

/** Original background motif: running-track lane lines. */
function TrackLines() {
  return (
    <svg aria-hidden="true" className="pointer-events-none absolute -right-40 -top-24 -z-10 h-[520px] w-[900px] opacity-60" viewBox="0 0 900 520" fill="none">
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <path key={i} d={`M ${-60 + i * 28} 520 C ${220 + i * 18} ${420 - i * 10}, ${520 - i * 6} ${120 + i * 22}, ${960} ${40 + i * 30}`} stroke="var(--p-line)" strokeWidth="1.5" />
      ))}
    </svg>
  );
}

