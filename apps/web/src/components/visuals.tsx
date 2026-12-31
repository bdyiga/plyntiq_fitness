import { comparePeriods, type Point, type TranslationInsight } from "@plyntiq/analytics";
import { ASSESSMENT_METHODS, type AssessmentMethod } from "@plyntiq/shared";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Link } from "react-router";
import { formatValue, shortDate, type Metric, type TrainingData } from "../lib/metrics";
import { ChangeText, Marker, useWidth, type Tone } from "./charts";
import { Flag, ShowMore } from "./ui";

/*
 * Drawn sport graphics: the ghost race, the jump comparison, before and after,
 * and the training calendar. All original line drawings, all from the
 * athlete's own logs.
 */

/** Data-quality flags in a few words; the full message is behind "Show more". */
export const FLAG_SHORT: Record<TranslationInsight["flags"][number]["code"], string> = {
  too_few_tests: "Few tests",
  too_few_training: "Little training logged",
  short_period: "Short period",
  mixed_methods: "Mixed methods",
  hand_timing: "Hand-timed result",
  large_gap: "Long gap between tests",
  no_data: "Nothing logged",
};

const reducedMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? true;

/** The first and latest results measured the same way as the latest repeatable one, so like races like. */
export function sameMethodPair(points: readonly Point[]): [Point, Point] | null {
  const by = new Map<string, Point[]>();
  for (const p of points) by.set(p.method ?? "", [...(by.get(p.method ?? "") ?? []), p]);
  const latest = [...points].reverse().find((p) => by.get(p.method ?? "")!.length > 1);
  if (!latest) return null;
  const same = by.get(latest.method ?? "")!;
  return [same[0]!, same.at(-1)!];
}

export const methodText = (m: string | undefined) => (m ? (ASSESSMENT_METHODS[m as AssessmentMethod] ?? m.replace(/_/g, " ")) : "");

const STRIDES = [
  "M23 13L18 27M22 15l8 5 5-5M22 15l-8 4-3 6M18 27l10 4-2 10M18 27l-6 9-10 1",
  "M22 13L18 27M21 15l4 7 6 0M21 15l-3 8-5 3M18 27l5 8-7 7M18 27l-1 9-9 3",
];

/** A drawn sprinter; `ghost` is the dashed outline of an earlier result. */
export function Runner({ color, ghost = false, stride = 0 }: { color: string; ghost?: boolean; stride?: number }) {
  return (
    <>
      <circle cx="25" cy="6.5" r="4.6" fill={ghost ? "none" : color} stroke={color} strokeWidth={ghost ? 1.8 : 0} />
      <path d={STRIDES[stride % 2]} fill="none" stroke={color} strokeWidth={ghost ? 2 : 4.6} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={ghost ? "3 3.4" : undefined} />
    </>
  );
}

function Jumper({ color, ghost = false }: { color: string; ghost?: boolean }) {
  return (
    <>
      <circle cx="15" cy="8" r="4.6" fill={ghost ? "none" : color} stroke={color} strokeWidth={ghost ? 1.8 : 0} />
      <path d="M15 17v14M15 19L6 15 4 3M15 19l9-4 2-12M15 31l-8 5 3 9M15 31l6 7-2 9" fill="none" stroke={color} strokeWidth={ghost ? 2 : 4.4} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={ghost ? "3 3.4" : undefined} />
    </>
  );
}

/**
 * The latest sprint against the first, at their real times. It stops when the
 * first of the two crosses the line, so the gap is there to see. Each runner
 * moves at an even pace: a 20 m time doesn't say how the speed changed.
 */
export function GhostRace({ first, last, tone = "day" }: { first: Point; last: Point; tone?: Tone }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const finish = Math.min(first.value, last.value);
  const [t, setT] = useState(finish);
  const frame = useRef(0);
  const night = tone === "night";

  const run = useCallback(() => {
    cancelAnimationFrame(frame.current);
    if (reducedMotion()) return setT(finish);
    const start = performance.now() + 350;
    const step = (now: number) => {
      const s = Math.max(0, (now - start) / 1000);
      setT(Math.min(s, finish));
      if (s < finish) frame.current = requestAnimationFrame(step);
    };
    frame.current = requestAnimationFrame(step);
  }, [finish]);

  // Plays once, when it scrolls into view.
  useEffect(() => {
    setT(finish);
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        io.disconnect();
        run();
      },
      { threshold: 0.5 },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      cancelAnimationFrame(frame.current);
    };
  }, [finish, ref, run]);

  const gap = first.value - last.value;
  const done = t >= finish;
  const x0 = 26;
  const x1 = w - 46;
  const soft = night ? "var(--p-night-ink-2)" : "var(--p-ink-2)";
  const lane = (p: Point, y: number, ghost: boolean) => {
    const k = Math.min(1, t / p.value);
    const stride = !done && t > 0 ? Math.floor(t * 9 + (ghost ? 1 : 0)) : 0;
    const color = ghost ? (night ? "var(--p-night-line)" : "var(--p-line-strong)") : night ? "var(--p-sand)" : "var(--p-ink)";
    return (
      <g transform={`translate(${x0 + (x1 - x0) * k - 30} ${y}) scale(1.24)`}>
        <Runner color={color} ghost={ghost} stride={stride} />
      </g>
    );
  };

  return (
    <div>
      <div className="flex items-end justify-between gap-3">
        <p className="tabular text-[clamp(2.75rem,14vw,4.25rem)] font-extrabold leading-none tracking-[-0.05em]">
          {done ? (Math.abs(gap) < 0.005 ? "Level" : formatValue(Math.abs(gap), 2)) : formatValue(t, 2)}
          {(!done || Math.abs(gap) >= 0.005) && <span className="ml-2 text-xl font-bold tracking-tight">s{done ? (gap > 0 ? " faster" : " slower") : ""}</span>}
        </p>
        <button type="button" onClick={run} className={`min-h-11 shrink-0 text-[15px] font-bold ${night ? "text-sand" : "text-accent"}`}>Run again</button>
      </div>
      <div ref={ref} className="mt-3">
        <svg width={w} height="206" role="img" aria-label={`Latest 20 m sprint ${formatValue(last.value, 2)} s against the first, ${formatValue(first.value, 2)} s`} className="block">
          <rect width={w} height="176" rx="16" fill={night ? "color-mix(in srgb, var(--p-night-line) 8%, transparent)" : "var(--p-bg)"} />
          {[0, 5, 10, 15, 20].map((m) => {
            const x = x0 + ((x1 - x0) * m) / 20;
            return (
              <g key={m}>
                <line x1={x} x2={x} y1="0" y2="176" stroke={soft} strokeWidth={m === 20 ? 2.5 : 1} opacity={m === 0 || m === 20 ? 0.8 : 0.35} strokeDasharray={m % 10 ? "4 6" : undefined} />
                {m % 10 === 0 && (
                  <text x={x} y="198" textAnchor="middle" fontSize="13" fontWeight="700" fill={soft}>{m === 0 ? "0" : `${m} m`}</text>
                )}
              </g>
            );
          })}
          <text x={x0 + 8} y="20" fontSize="13" fontWeight="800" fill={night ? "var(--p-sand)" : "var(--p-ink)"}>Now, {shortDate(last.date)}</text>
          <text x={x0 + 8} y="108" fontSize="13" fontWeight="700" fill={soft}>Then, {shortDate(first.date)}</text>
          {lane(last, 30, false)}
          {lane(first, 116, true)}
        </svg>
      </div>
    </div>
  );
}

/** First and latest jump as columns drawn to scale from the ground. */
export function JumpCompare({ first, last, unit, decimals }: { first: Point; last: Point; unit: string; decimals: number }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const h = 250;
  const ground = h - 28;
  const scale = (ground - 66) / Math.max(first.value, last.value);
  const bw = Math.min(110, w * 0.28);
  const column = (p: Point, cx: number, ghost: boolean) => {
    const top = ground - p.value * scale;
    return (
      <>
        <path d={`M${cx - bw / 2} ${ground}V${top + 6}q0-6 6-6h${bw - 12}q6 0 6 6V${ground}z`} fill={ghost ? "var(--p-surface-2)" : "var(--p-accent)"} />
        <g transform={`translate(${cx - 18} ${top - 60}) scale(1.2)`}>
          <Jumper color={ghost ? "var(--p-line-strong)" : "var(--p-ink)"} ghost={ghost} />
        </g>
        <text x={cx} y={ground - 14} textAnchor="middle" fontSize="20" fontWeight="800" fill={ghost ? "var(--p-ink)" : "var(--p-on-accent)"}>
          {formatValue(p.value, decimals)} {unit}
        </text>
        <text x={cx} y={h - 6} textAnchor="middle" fontSize="13" fontWeight="700" fill="var(--p-ink-2)">
          {ghost ? "Then" : "Now"}, {shortDate(p.date)}
        </text>
      </>
    );
  };
  return (
    <div ref={ref}>
      <svg width={w} height={h} role="img" aria-label={`Jump ${formatValue(first.value, decimals)} then ${formatValue(last.value, decimals)} ${unit}`} className="block">
        {column(first, w * 0.3, true)}
        {column(last, w * 0.7, false)}
        <line x1="0" x2={w} y1={ground} y2={ground} stroke="var(--p-ink-2)" />
      </svg>
    </div>
  );
}

/** Averages either side of a date the athlete picks with the slider. */
export function BeforeAfter({ performance, training, metric, unit }: { performance: Point[]; training: Point[]; metric: Metric; unit: string }) {
  const [split, setSplit] = useState<number | null>(null);
  const [ref, w] = useWidth<HTMLDivElement>();
  const id = useId();
  if (performance.length < 2) return null;
  const n = performance.length;
  const i = Math.min(Math.max(1, split ?? Math.ceil(n / 2)), n - 1);
  const from = performance[i]!;
  const r = comparePeriods(performance, training, from.t, metric.meta.better);
  if (r.baseline.mean === null || r.current.mean === null) return null;
  const d = metric.meta.decimals;
  const h = 190;
  /** Room for the value labels on the left and the dates underneath, so the dots have a scale. */
  const left = 44;
  const bottom = 22;
  const values = performance.map((p) => p.value);
  const pad = (Math.max(...values) - Math.min(...values) || 1) * 0.25;
  const lo = Math.min(...values) - pad;
  const hi = Math.max(...values) + pad;
  const t0 = performance[0]!.t;
  const span = performance.at(-1)!.t - t0 || 1;
  const x = (t: number) => left + 10 + ((t - t0) / span) * (w - left - 26);
  const y = (v: number) => {
    const k = (v - lo) / (hi - lo);
    return metric.meta.better === "lower" ? 14 + k * (h - bottom - 28) : h - bottom - 14 - k * (h - bottom - 28);
  };
  const ticks = [Math.min(...values), Math.max(...values)];
  const sx = (x(performance[i - 1]!.t) + x(from.t)) / 2;
  return (
    <section className="rounded-[22px] border border-line bg-surface p-[18px]" aria-labelledby={`${id}-t`}>
      <div className="flex items-center justify-between gap-3">
        <h2 id={`${id}-t`} className="text-xl font-extrabold tracking-tight">Before and after</h2>
        <ChangeText metric={metric} change={r.percent !== null && r.direction ? { percent: r.percent, direction: r.direction } : null} className="text-up" />
      </div>
      <div className="mt-3 grid grid-cols-[1fr_auto_1fr] items-center gap-2.5 text-center">
        <p>
          <span className="block text-[26px] font-extrabold leading-tight tracking-[-0.03em]">{formatValue(r.baseline.mean, d)}</span>
          <span className="text-sm font-bold text-ink-2">Average before</span>
        </p>
        <span aria-hidden="true" className="text-2xl text-ink-2">→</span>
        <p>
          <span className="block text-[26px] font-extrabold leading-tight tracking-[-0.03em]">{formatValue(r.current.mean, d)} {unit}</span>
          <span className="text-sm font-bold text-ink-2">Average after</span>
        </p>
      </div>
      <div ref={ref} className="mt-2">
        <svg width={w} height={h} aria-hidden="true" className="block">
          <rect x={sx} width={Math.max(0, w - sx)} height={h - bottom} rx="12" fill="var(--p-highlight)" opacity="0.6" />
          {ticks.map((v) => (
            <g key={v}>
              <line x1={left} x2={w} y1={y(v)} y2={y(v)} stroke="var(--p-line)" strokeDasharray="3 4" />
              <text x={left - 6} y={y(v) + 4} textAnchor="end" fontSize="12" fontWeight="700" fill="var(--p-ink-2)">{formatValue(v, d)}</text>
            </g>
          ))}
          <text x={x(t0)} y={h - 5} fontSize="12" fontWeight="700" fill="var(--p-ink-2)" textAnchor="start">{shortDate(performance[0]!.date)}</text>
          <text x={x(performance.at(-1)!.t)} y={h - 5} fontSize="12" fontWeight="700" fill="var(--p-ink-2)" textAnchor="end">{shortDate(performance.at(-1)!.date)}</text>
          <line x1={left} x2={sx - 6} y1={y(r.baseline.mean)} y2={y(r.baseline.mean)} stroke="var(--p-line-strong)" strokeWidth="3" strokeLinecap="round" />
          <line x1={sx + 6} x2={w - 6} y1={y(r.current.mean)} y2={y(r.current.mean)} stroke="var(--p-accent)" strokeWidth="3" strokeLinecap="round" />
          {performance.map((p, j) => (
            <Marker key={`${p.ref.id}-${p.t}`} x={x(p.t)} y={y(p.value)} r={7} method={p.method} color={j < i ? "var(--p-line-strong)" : "var(--p-accent)"} bg="var(--p-surface)" />
          ))}
        </svg>
      </div>
      {n > 2 && (
        <input type="range" min={1} max={n - 1} value={i} onChange={(e) => setSplit(Number(e.target.value))} aria-label="Where the after period begins" aria-valuetext={`After starts ${shortDate(from.date)}`} className="slider mt-1" />
      )}
      <p className="text-center text-sm font-extrabold">After starts {shortDate(from.date)}</p>
      {r.flags.length > 0 && <div className="mt-3 flex flex-wrap gap-2">{r.flags.map((f) => <Flag key={f.code} tone="warn">{FLAG_SHORT[f.code]}</Flag>)}</div>}
      <ShowMore>
        <p>
          {r.baseline.count} {r.baseline.count === 1 ? "test" : "tests"} before and {r.current.count} after, with {r.trainingBetween} training {r.trainingBetween === 1 ? "point" : "points"} in between.
        </p>
        {r.flags.map((f) => <p key={f.code}>{f.message}</p>)}
      </ShowMore>
    </section>
  );
}

const WEEKS = 12;
const DAY_MS = 86_400_000;

interface Entry {
  kind: "trained" | "tested";
  text: string;
  to: string;
}

/** Twelve weeks at a glance: filled squares are training days, outlined ones are test days. */
export function TrainingCalendar({ data }: { data: TrainingData }) {
  const [picked, setPicked] = useState<string | null>(null);
  const today = Date.parse(`${data.today}T00:00:00Z`);
  const monday = today - ((new Date(today).getUTCDay() + 6) % 7) * DAY_MS;
  const start = monday - (WEEKS - 1) * 7 * DAY_MS;
  const days = new Map<string, Entry[]>();
  const add = (date: string, e: Entry) => days.set(date, [...(days.get(date) ?? []), e]);
  for (const w of data.workouts) add(w.workoutDate, { kind: "trained", text: `Strength, ${w.sets.length} ${w.sets.length === 1 ? "set" : "sets"}`, to: `/workouts/${w.id}/edit` });
  for (const c of data.conditioning) add(c.sessionDate, { kind: "trained", text: `Conditioning, ${Math.round(c.durationS / 60)} min`, to: `/conditioning/${c.id}/edit` });
  for (const a of data.assessments) add(a.assessedOn, { kind: "tested", text: `${a.definitionId === "sprint_20m" ? "20 m sprint" : "Vertical jump"} ${a.value} ${a.unit}`, to: `/assessments/${a.id}/edit` });
  const recent = [...days].sort((a, b) => b[0].localeCompare(a[0])).flatMap(([date, es]) => es.map((e) => ({ date, ...e }))).slice(0, 6);
  const shown = picked ? days.get(picked) : undefined;

  return (
    <section aria-labelledby="calendar-title" className="rounded-[22px] border border-line bg-surface p-[18px]">
      <div className="flex items-center justify-between gap-3">
        <h2 id="calendar-title" className="text-xl font-extrabold tracking-tight">{WEEKS} weeks</h2>
        <p className="flex gap-3.5 text-[13px] font-bold text-ink-2">
          <span className="flex items-center gap-1.5"><span aria-hidden="true" className="h-3 w-3 rounded bg-accent" />Trained</span>
          <span className="flex items-center gap-1.5"><span aria-hidden="true" className="h-3 w-3 rounded border-[2.5px] border-accent" />Tested</span>
        </p>
      </div>
      <div className="mt-3.5 grid items-center gap-1" style={{ gridTemplateColumns: `20px repeat(${WEEKS}, minmax(0, 1fr))` }}>
        {Array.from({ length: 7 }, (_, row) => [
          <span key={`d${row}`} aria-hidden="true" className="text-xs font-bold text-ink-2">{"MTWTFSS"[row]}</span>,
          ...Array.from({ length: WEEKS }, (_, col) => {
            const t = start + (col * 7 + row) * DAY_MS;
            const date = new Date(t).toISOString().slice(0, 10);
            const es = days.get(date);
            if (!es) return <span key={date} aria-hidden="true" className={`aspect-square rounded-md bg-surface-2/60 ${t > today ? "invisible" : ""}`} />;
            const trained = es.some((e) => e.kind === "trained");
            const tested = es.some((e) => e.kind === "tested");
            return (
              <button
                key={date}
                type="button"
                aria-pressed={picked === date}
                aria-label={`${shortDate(date)}: ${es.map((e) => e.text).join(", ")}`}
                onClick={() => setPicked(picked === date ? null : date)}
                className={`grid aspect-square place-items-center rounded-md focus:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface ${trained ? "bg-accent" : "border-[2.5px] border-accent"} ${picked === date ? "ring-2 ring-ink ring-offset-2 ring-offset-surface" : ""}`}
              >
                {trained && tested && <span className="h-2/5 w-2/5 rounded-full bg-surface" />}
              </button>
            );
          }),
        ])}
      </div>
      <p aria-live="polite" className="mt-3 min-h-6 text-sm font-semibold">
        {picked && shown ? `${shortDate(picked)}: ${shown.map((e) => e.text).join(", ")}` : <span className="text-ink-2">Tap a day</span>}
      </p>
      <ShowMore>
        <ul aria-label="Recent activity" className="divide-y divide-line">
          {recent.map((r) => (
            <li key={r.to}>
              <Link to={r.to} className="flex min-h-11 items-center justify-between gap-3 hover:text-ink">
                <span>{shortDate(r.date)}</span>
                <span className="text-right font-semibold text-ink">{r.text}</span>
              </Link>
            </li>
          ))}
        </ul>
        <Link to="/history" className="font-bold text-accent underline">See everything</Link>
      </ShowMore>
    </section>
  );
}
