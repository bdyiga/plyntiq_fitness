import { compareTrainingAndPerformance, DAY_MS, inWindow, type Point, type TranslationInsight } from "@plyntiq/analytics";
import type { AthleticGoalId } from "@plyntiq/shared";
import { useMemo, useState } from "react";
import { Link } from "react-router";
import {
  formatValue,
  GOAL_DEFAULTS,
  metaFor,
  PERFORMANCE_METRICS,
  periodEnd,
  periodStart,
  PERIODS,
  shortDate,
  TRAINING_METRICS,
  type Metric,
  type PeriodId,
  type TrainingData,
} from "../lib/metrics";
import { capital, isWeekly, MethodKey, METRIC_NAMES, MetricChart, Slope } from "./charts";
import { Flag, Segmented, ShowMore } from "./ui";
import { BeforeAfter, FLAG_SHORT, GhostRace, JumpCompare, methodText, sameMethodPair } from "./visuals";

interface Props {
  data: TrainingData;
  initialGoal: AthleticGoalId;
  /** Fictional data: no links to records. */
  demo?: boolean;
  /** Leave out Race your old self, where the page already shows the race. */
  race?: boolean;
}

const card = "rounded-[22px] border border-line bg-surface p-[18px]";
const TRAINING_OPTIONS = TRAINING_METRICS.map((m) => ({ id: m.id, label: { squat_e1rm: "Squat", lower_volume: "Leg volume", conditioning_load: "Conditioning" }[m.id] ?? capital(m.meta.label) }));
const TEST_OPTIONS = PERFORMANCE_METRICS.map((m) => ({ id: m.id, label: m.id === "vertical_jump" ? "Jump" : (METRIC_NAMES[m.id] ?? capital(m.meta.label)) }));

/**
 * The Performance Translation Explorer: a training metric and a performance
 * metric on one timeline, with the comparison, a race or jump picture and a
 * before-and-after split. Everything is calculated, nothing is predicted.
 */
export function TranslationExplorer({ data, initialGoal, demo = false, race = true }: Props) {
  const [trainingId, setTrainingId] = useState(GOAL_DEFAULTS[initialGoal].training);
  const [performanceId, setPerformanceId] = useState(GOAL_DEFAULTS[initialGoal].performance);
  const [period, setPeriod] = useState<PeriodId>("12");
  /** The moment both charts are read at; null means the latest. */
  const [moment, setMoment] = useState<number | null>(null);

  const training = TRAINING_METRICS.find((m) => m.id === trainingId)!;
  const performance = PERFORMANCE_METRICS.find((m) => m.id === performanceId)!;

  const { tPoints, pPoints, domain, times, tMeta, pMeta, insight } = useMemo(() => {
    const to = periodEnd(data.today);
    const tMeta = metaFor(training, data);
    const pMeta = metaFor(performance, data);
    const allT = training.series(data);
    const allP = performance.series(data);
    const earliest = Math.min(allT[0]?.t ?? to, allP[0]?.t ?? to);
    const from = Math.max(periodStart(data.today, period), period === "all" ? earliest : -Infinity);
    const tPoints = inWindow(allT, from, to);
    const pPoints = inWindow(allP, from, to);
    const times = [...new Set([...tPoints, ...pPoints].map((p) => p.t))].sort((a, b) => a - b);
    return { tPoints, pPoints, domain: [from, to] as [number, number], times, tMeta, pMeta, insight: compareTrainingAndPerformance(tPoints, pPoints, tMeta, pMeta) };
  }, [data, training, performance, period]);

  const index = moment === null ? times.length - 1 : Math.max(0, times.indexOf(moment));
  const cursor = times[index];
  const nearest = (t: number) => setMoment(times.reduce((a, b) => (Math.abs(b - t) < Math.abs(a - t) ? b : a), times[0] ?? 0));
  const change = (set: (id: string) => void) => (id: string) => {
    set(id);
    setMoment(null);
  };
  // The same period as the charts above, so the race agrees with the comparison.
  const pair = sameMethodPair(pPoints);
  const day = (t: number) => shortDate(new Date(t).toISOString().slice(0, 10));

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      {/* One line of choices, so the chart is in view straight away on a phone. */}
      <div className="flex flex-wrap items-center gap-2 lg:col-span-2">
        <Picker label="Training metric" options={TRAINING_OPTIONS} value={trainingId} onChange={change(setTrainingId)} />
        <span aria-hidden="true" className="text-sm font-bold text-ink-2">vs</span>
        <Picker label="Performance test" options={TEST_OPTIONS} value={performanceId} onChange={change(setPerformanceId)} />
        <div className="max-sm:basis-full">
          <Segmented<PeriodId> label="Period" options={PERIODS} value={period} onChange={(p) => { setPeriod(p); setMoment(null); }} />
        </div>
      </div>

      <section aria-label="Training and test on one timeline" className="night-grid rounded-[22px] bg-night p-[18px] text-night-ink lg:col-span-2">
        <Reading metric={training} unit={tMeta.unit} points={tPoints} cursor={cursor} />
        <MetricChart tone="night" metric={training} points={tPoints} domain={domain} cursor={cursor} onPoint={times.length ? nearest : undefined} />
        <div className="h-5" />
        <Reading metric={performance} unit={pMeta.unit} points={pPoints} cursor={cursor} />
        <MetricChart tone="night" metric={performance} points={pPoints} domain={domain} cursor={cursor} onPoint={times.length ? nearest : undefined} />
        <MethodKey points={pPoints} tone="night" />
        {cursor !== undefined && (
          <>
            {times.length > 1 && (
              <input type="range" min={0} max={times.length - 1} value={index} onChange={(e) => setMoment(times[Number(e.target.value)]!)} aria-label="Move through time" aria-valuetext={day(cursor)} className="slider slider-night mt-1.5" />
            )}
            <p className="text-center text-[15px] font-extrabold">{day(cursor)}</p>
          </>
        )}
        <ShowMore tone="night">
          <p>{training.note}</p>
          <TestLeadIn tests={pPoints} training={tPoints} cursor={cursor} decimals={training.meta.decimals} />
          <PointTable metric={training} unit={tMeta.unit} points={tPoints} linked={!demo} />
          <PointTable metric={performance} unit={pMeta.unit} points={pPoints} linked={!demo} />
        </ShowMore>
      </section>

      <InsightCard insight={insight} training={training} performance={performance} data={data} />

      {pair &&
        (performance.id === "sprint_20m" ? (
          race &&
          <section aria-labelledby="race-old-self" className={card}>
            <h2 id="race-old-self" className="mb-2 text-xl font-extrabold tracking-tight">Race your old self</h2>
            <GhostRace first={pair[0]} last={pair[1]} />
            <ShowMore>
              <p>
                Your first and latest {methodText(pair[1].method).toLowerCase()} results, at real speed: {formatValue(pair[0].value, 2)} s then {formatValue(pair[1].value, 2)} s. It stops when the first runner crosses the line. Each is drawn at an even pace, since a 20 m time doesn't say how the speed changed along the way.
              </p>
            </ShowMore>
          </section>
        ) : (
          <section aria-labelledby="then-now" className={card}>
            <h2 id="then-now" className="mb-2 text-xl font-extrabold tracking-tight">Then and now</h2>
            <JumpCompare first={pair[0]} last={pair[1]} unit={pMeta.unit} decimals={performance.meta.decimals} />
          </section>
        ))}

      <div className="lg:col-span-2">
        <BeforeAfter key={`${performanceId}-${period}`} performance={pPoints} training={tPoints} metric={performance} unit={pMeta.unit} />
      </div>
    </div>
  );
}

/** A small pill-shaped menu: one choice among a few, without a full row of buttons. */
function Picker({ label, options, value, onChange }: { label: string; options: readonly { id: string; label: string }[]; value: string; onChange: (id: string) => void }) {
  return (
    <label className="relative inline-flex min-w-0">
      <span className="sr-only">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="min-h-11 appearance-none rounded-full border border-line-strong bg-surface py-2 pl-4 pr-9 text-[15px] font-bold text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        {options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
      </select>
      <span aria-hidden="true" className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-xs text-ink-2">▼</span>
    </label>
  );
}

/** The metric's name and its latest value at the chosen moment. */
function Reading({ metric, unit, points, cursor }: { metric: Metric; unit: string; points: Point[]; cursor: number | undefined }) {
  const at = cursor === undefined ? undefined : [...points].reverse().find((p) => p.t <= cursor);
  return (
    <div className="flex items-end justify-between gap-3">
      <p className="text-sm font-bold text-night-ink-2">
        {METRIC_NAMES[metric.id]}
        {metric.meta.better === "lower" ? ", faster is up" : isWeekly(metric) ? ", by week" : ""}
        {at && at.t !== cursor && <span className="block font-semibold">from {shortDate(at.date)}</span>}
      </p>
      <p className="whitespace-nowrap text-[27px] font-extrabold leading-tight tracking-[-0.03em]">
        {at ? formatValue(at.value, metric.meta.decimals) : "–"} {at && <span className="text-sm tracking-normal text-night-ink-2">{unit}</span>}
      </p>
    </div>
  );
}

/** Training in the two weeks before the test being read: the work most likely to be "in" that result. */
function TestLeadIn({ tests, training, cursor, decimals }: { tests: Point[]; training: Point[]; cursor: number | undefined; decimals: number }) {
  const test = cursor === undefined ? undefined : [...tests].reverse().find((p) => p.t <= cursor);
  if (!test) return null;
  const before = training.filter((p) => p.t <= test.t && p.t > test.t - 14 * DAY_MS);
  return (
    <p>
      {before.length
        ? `Training in the 2 weeks before the ${shortDate(test.date)} test: ${before.map((p) => `${shortDate(p.date)} (${formatValue(p.value, decimals)})`).join(", ")}.`
        : `No training points in the 2 weeks before the ${shortDate(test.date)} test.`}
    </p>
  );
}

const RECORD_PATH = { workout: "/workouts", assessment: "/assessments", conditioning: "/conditioning" } as const;

/** Every value in a chart, as a table; each date opens its record. */
function PointTable({ metric, unit, points, linked }: { metric: Metric; unit: string; points: Point[]; linked: boolean }) {
  if (!points.length) return null;
  return (
    <table className="tabular w-full">
      <thead>
        <tr className="border-b border-night-line/25 text-night-ink">
          <th scope="col" className="py-1.5 text-left font-bold">{capital(metric.meta.label)}</th>
          <th scope="col" className="py-1.5 text-right font-bold">{unit}</th>
        </tr>
      </thead>
      <tbody>
        {points.map((p) => (
          <tr key={`${p.ref.id}-${p.t}`} className="border-b border-night-line/15">
            <td className="py-1.5">
              {linked ? <Link to={`${RECORD_PATH[p.ref.kind]}/${p.ref.id}/edit`} className="font-bold text-sand underline underline-offset-2">{shortDate(p.date)}</Link> : shortDate(p.date)}
              {p.method ? `, ${methodText(p.method)}` : ""}
            </td>
            <td className="py-1.5 text-right">{formatValue(p.value, metric.meta.decimals)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const HEADLINES: Record<TranslationInsight["relationship"], string> = {
  moved_together: "Both improved",
  training_only: "Training up, test not yet",
  performance_only: "Test up, training flat",
  neither: "Neither improved",
  not_enough_data: "Too early to compare",
};
export const insightHeadline = (i: TranslationInsight) => HEADLINES[i.relationship];

/** What moved, in two small pictures; the full wording, limits and next step sit behind "Show more". */
export function InsightCard({ insight, training, performance, data, link }: { insight: TranslationInsight; training: Metric; performance: Metric; data: TrainingData; link?: boolean }) {
  return (
    <section aria-labelledby="insight-title" className={card}>
      <div className="flex min-h-7 items-center justify-between gap-3">
        <h2 id="insight-title" className="text-xl font-extrabold tracking-tight">{insightHeadline(insight)}</h2>
        {link && <Link to="/performance" className="-my-2 inline-flex min-h-11 items-center text-[15px] font-bold text-accent">Open</Link>}
      </div>
      <div className="mt-3.5 grid grid-cols-2 gap-3.5">
        {([[training, insight.training], [performance, insight.performance]] as const).map(([m, c]) => (
          <div key={m.id} className="min-w-0 rounded-2xl bg-bg p-3">
            <p className="text-sm font-bold text-ink-2">{METRIC_NAMES[m.id]}</p>
            {c ? (
              <>
                <p className="whitespace-nowrap text-[clamp(1.375rem,7vw,1.875rem)] font-extrabold leading-tight tracking-[-0.04em]">
                  {c.direction === "same" ? "Steady" : (
                    <>
                      <span aria-hidden="true" className="align-[0.15em] text-[0.6em]">{c.direction === "better" ? "▲" : "▼"}</span> {formatValue(Math.abs(c.percent), 1)}%
                      <span className="sr-only">{c.direction === "better" ? " better" : " worse"}</span>
                    </>
                  )}
                </p>
                <Slope change={c} decimals={m.meta.decimals} unit={metaFor(m, data).unit} />
              </>
            ) : (
              <p className="mt-1 text-sm text-ink-2">Needs 2 results</p>
            )}
          </div>
        ))}
      </div>
      {insight.flags.length > 0 && <div className="mt-3 flex flex-wrap gap-2">{insight.flags.map((f) => <Flag key={f.code} tone="warn">{FLAG_SHORT[f.code]}</Flag>)}</div>}
      <p className="mt-2.5 text-sm font-bold text-ink-2">Same period, not proof of cause.</p>
      <ShowMore>
        <p className="font-bold text-ink">{insight.summary}</p>
        <ul className="list-disc space-y-1.5 pl-5">{insight.limitations.map((l) => <li key={l}>{l}</li>)}</ul>
        <p><b className="text-ink">Next:</b> {insight.nextStep}</p>
        <p>Calculated from your logs, not AI.</p>
      </ShowMore>
    </section>
  );
}
