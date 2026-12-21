import {
  comparePeriods,
  compareTrainingAndPerformance,
  DAY_MS,
  inWindow,
  type Point,
  type TranslationInsight,
} from "@plyntiq/analytics";
import { ATHLETIC_GOALS, type AthleticGoalId } from "@plyntiq/shared";
import { useId, useMemo, useState } from "react";
import { Link } from "react-router";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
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
import { Flag, Segmented, SelectField } from "./ui";

interface Props {
  data: TrainingData;
  initialGoal: AthleticGoalId;
  /** Fictional data: no links to records. */
  demo?: boolean;
}

const RECORD_PATH = { workout: "/workouts", assessment: "/assessments", conditioning: "/conditioning" } as const;

/**
 * The Performance Translation Explorer: a training metric and a performance
 * metric on one timeline, with the comparison, data-quality checks and a
 * before-and-after split. Everything is calculated, nothing is predicted.
 */
export function TranslationExplorer({ data, initialGoal, demo = false }: Props) {
  const [goal, setGoal] = useState<AthleticGoalId>(initialGoal);
  const [trainingId, setTrainingId] = useState(GOAL_DEFAULTS[initialGoal].training);
  const [performanceId, setPerformanceId] = useState(GOAL_DEFAULTS[initialGoal].performance);
  const [period, setPeriod] = useState<PeriodId>("12");
  const [selected, setSelected] = useState<Point | null>(null);

  const training = TRAINING_METRICS.find((m) => m.id === trainingId)!;
  const performance = PERFORMANCE_METRICS.find((m) => m.id === performanceId)!;
  const tMeta = metaFor(training, data);
  const pMeta = metaFor(performance, data);

  const { tPoints, pPoints, domain, insight } = useMemo(() => {
    const to = periodEnd(data.today);
    const allT = training.series(data);
    const allP = performance.series(data);
    const earliest = Math.min(allT[0]?.t ?? to, allP[0]?.t ?? to);
    const from = Math.max(periodStart(data.today, period), period === "all" ? earliest : -Infinity);
    const tPoints = inWindow(allT, from, to);
    const pPoints = inWindow(allP, from, to);
    const insight = compareTrainingAndPerformance(tPoints, pPoints, tMeta, pMeta);
    return { tPoints, pPoints, domain: [from, to] as [number, number], insight };
  }, [data, training, performance, period, tMeta, pMeta]);

  function chooseGoal(g: AthleticGoalId) {
    setGoal(g);
    setTrainingId(GOAL_DEFAULTS[g].training);
    setPerformanceId(GOAL_DEFAULTS[g].performance);
    setSelected(null);
  }

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-3">
        <SelectField label="Goal" name="explorer-goal" value={goal} onChange={(e) => chooseGoal(e.target.value as AthleticGoalId)}>
          {ATHLETIC_GOALS.map((g) => (
            <option key={g.id} value={g.id}>{g.name}</option>
          ))}
        </SelectField>
        <SelectField label="Training metric" name="explorer-training" value={trainingId} onChange={(e) => { setTrainingId(e.target.value); setSelected(null); }}>
          {TRAINING_METRICS.map((m) => (
            <option key={m.id} value={m.id}>{capital(m.meta.label)}</option>
          ))}
        </SelectField>
        <SelectField label="Performance test" name="explorer-performance" value={performanceId} onChange={(e) => { setPerformanceId(e.target.value); setSelected(null); }}>
          {PERFORMANCE_METRICS.map((m) => (
            <option key={m.id} value={m.id}>{capital(m.meta.label)}</option>
          ))}
        </SelectField>
      </div>
      <Segmented label="Period" options={PERIODS} value={period} onChange={(p) => { setPeriod(p); setSelected(null); }} />

      <div className="grid gap-3 sm:grid-cols-2">
        <ChangeCard metric={training} unit={tMeta.unit} change={insight.training} count={tPoints.length} />
        <ChangeCard metric={performance} unit={pMeta.unit} change={insight.performance} count={pPoints.length} />
      </div>

      <div className="space-y-2 rounded-2xl border border-line bg-surface p-3 sm:p-4">
        <SyncedChart metric={training} unit={tMeta.unit} points={tPoints} domain={domain} selected={selected} onSelect={setSelected} />
        <SyncedChart metric={performance} unit={pMeta.unit} points={pPoints} domain={domain} selected={selected} onSelect={setSelected} />
        <p className="px-1 text-xs text-ink-2">Tap or click a point to inspect it. Both charts share one timeline.</p>
      </div>

      {selected && (
        <Inspector point={selected} training={tPoints} metric={[training, performance].find((m) => m.series(data).some((p) => p.ref.id === selected.ref.id && p.t === selected.t)) ?? performance} data={data} demo={demo} onClose={() => setSelected(null)} />
      )}

      <InsightPanel insight={insight} />
      <BeforeAfter performance={pPoints} training={tPoints} metric={performance} unit={pMeta.unit} />
    </div>
  );
}

function capital(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function ChangeCard({ metric, unit, change, count }: { metric: Metric; unit: string; change: TranslationInsight["training"]; count: number }) {
  const d = metric.meta.decimals;
  return (
    <div className="rounded-2xl border border-line bg-surface p-4">
      <p className="text-sm font-semibold text-ink-2">{capital(metric.meta.label)}</p>
      {change ? (
        <>
          <p className="tabular mt-1 text-3xl font-bold tracking-tight">
            {formatValue(change.current, d)} <span className="text-base font-semibold text-ink-2">{unit}</span>
          </p>
          <p className="tabular mt-1 text-sm">
            <Direction direction={change.direction} />{" "}
            {change.absolute >= 0 ? "+" : "−"}{formatValue(Math.abs(change.absolute), d)} {unit} ({change.percent >= 0 ? "+" : "−"}{formatValue(Math.abs(change.percent), 1)}%) since {shortDate(change.baselineDate)}
          </p>
        </>
      ) : (
        <p className="mt-2 text-sm text-ink-2">{count === 0 ? "Nothing logged in this period." : "Needs at least two data points to show a change."}</p>
      )}
    </div>
  );
}

/** Direction in words and a symbol, never colour alone. */
export function Direction({ direction }: { direction: "better" | "worse" | "same" }) {
  if (direction === "same") return <span className="font-semibold text-ink-2">→ Steady</span>;
  return direction === "better" ? (
    <span className="font-semibold text-up">▲ Better</span>
  ) : (
    <span className="font-semibold text-down">▼ Worse</span>
  );
}

function SyncedChart({
  metric,
  unit,
  points,
  domain,
  selected,
  onSelect,
}: {
  metric: Metric;
  unit: string;
  points: Point[];
  domain: [number, number];
  selected: Point | null;
  onSelect: (p: Point) => void;
}) {
  const titleId = useId();
  const d = metric.meta.decimals;
  const rows = points.map((p) => ({ ...p, v: Number(p.value.toFixed(d)) }));
  return (
    <figure aria-labelledby={titleId} className="m-0">
      <figcaption id={titleId} className="flex flex-wrap items-baseline justify-between gap-x-3 px-1">
        <span className="text-sm font-semibold">{capital(metric.meta.label)} <span className="font-normal text-ink-2">({unit})</span></span>
        <span className="text-xs text-ink-2">{metric.note}</span>
      </figcaption>
      {points.length === 0 ? (
        <p className="my-6 text-center text-sm text-ink-2">No {metric.meta.label} data in this period.</p>
      ) : (
        <div className="h-40 sm:h-48" aria-hidden="true">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart
              data={rows}
              syncId="translation"
              margin={{ top: 10, right: 12, bottom: 0, left: 0 }}
              onClick={(state) => {
                const p = (state as { activePayload?: { payload?: Point }[] } | null)?.activePayload?.[0]?.payload;
                if (p) onSelect(p);
              }}
            >
              <CartesianGrid stroke="var(--p-line)" strokeDasharray="2 4" vertical={false} />
              <XAxis dataKey="t" type="number" scale="time" domain={domain} tickFormatter={(t: number) => shortDate(new Date(t).toISOString().slice(0, 10))} stroke="var(--p-ink-2)" fontSize={12} tickLine={false} minTickGap={24} />
              <YAxis dataKey="v" domain={["auto", "auto"]} width={48} tickFormatter={(v: number) => formatValue(v, d)} stroke="var(--p-ink-2)" fontSize={12} tickLine={false} axisLine={false} reversed={metric.meta.better === "lower"} />
              <Tooltip
                cursor={{ stroke: "var(--p-line-strong)" }}
                content={({ active, payload }) => {
                  const p = active ? (payload?.[0]?.payload as (Point & { v: number }) | undefined) : undefined;
                  if (!p) return null;
                  return (
                    <div className="rounded-xl border border-line bg-surface px-3 py-2 text-sm shadow-lg">
                      <p className="font-semibold">{shortDate(p.date)}</p>
                      <p className="tabular">{formatValue(p.value, d)} {unit}</p>
                      <p className="text-xs text-ink-2">{p.detail}</p>
                    </div>
                  );
                }}
              />
              <Line
                type="monotone"
                dataKey="v"
                stroke="var(--p-accent)"
                strokeWidth={2.5}
                isAnimationActive={!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches}
                animationDuration={400}
                dot={(props: { cx?: number; cy?: number; payload?: Point; index?: number }) => {
                  const isSel = selected && props.payload && selected.ref.id === props.payload.ref.id && selected.t === props.payload.t;
                  return (
                    <circle
                      key={props.index}
                      cx={props.cx}
                      cy={props.cy}
                      r={isSel ? 7 : 4.5}
                      fill={isSel ? "var(--p-accent)" : "var(--p-surface)"}
                      stroke="var(--p-accent)"
                      strokeWidth={2}
                      style={{ cursor: "pointer" }}
                      onClick={() => props.payload && onSelect(props.payload)}
                    />
                  );
                }}
                activeDot={{ r: 7 }}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
      {/* Accessible summary: the same points as a list, keyboard-reachable for inspection. */}
      {points.length > 0 && (
        <details className="px-1 text-sm">
          <summary className="cursor-pointer text-xs font-semibold text-ink-2">Show {points.length} data points</summary>
          <ul className="mt-2 space-y-1">
            {points.map((p) => (
              <li key={`${p.ref.id}-${p.t}`}>
                <button type="button" onClick={() => onSelect(p)} className="tabular text-left underline-offset-2 hover:underline">
                  {shortDate(p.date)}: {formatValue(p.value, d)} {unit}
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </figure>
  );
}

function Inspector({ point, training, metric, data, demo, onClose }: { point: Point; training: Point[]; metric: Metric; data: TrainingData; demo: boolean; onClose: () => void }) {
  const unit = metaFor(metric, data).unit;
  // Training in the two weeks before a test is the work most likely to be "in" that result.
  const before = point.ref.kind === "assessment" ? training.filter((p) => p.t <= point.t && p.t > point.t - 14 * DAY_MS) : [];
  return (
    <section aria-label="Selected data point" className="rounded-2xl bg-surface-2 p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm text-ink-2">{capital(metric.meta.label)} · {shortDate(point.date)}</p>
          <p className="tabular text-2xl font-bold">{formatValue(point.value, metric.meta.decimals)} {unit}</p>
          <p className="text-sm">{point.detail}{point.method ? ` · ${point.method.replace(/_/g, " ")}` : ""}</p>
        </div>
        <button type="button" onClick={onClose} className="min-h-9 rounded-lg px-2 text-sm font-semibold text-ink-2 hover:text-ink" aria-label="Close details">Close</button>
      </div>
      {point.ref.kind === "assessment" && (
        <p className="mt-3 text-sm">
          {before.length
            ? `Training points in the 2 weeks before this test: ${before.map((p) => `${shortDate(p.date)} (${formatValue(p.value, 1)})`).join(", ")}.`
            : "No training points in the 2 weeks before this test."}
        </p>
      )}
      {!demo && (
        <Link to={`${RECORD_PATH[point.ref.kind]}/${point.ref.id}/edit`} className="mt-3 inline-block text-sm font-semibold text-accent underline">
          Open this record
        </Link>
      )}
    </section>
  );
}

export function InsightPanel({ insight }: { insight: TranslationInsight }) {
  return (
    <section className="rounded-2xl border border-line bg-surface p-5" aria-labelledby="insight-title">
      <p className="text-xs font-semibold tracking-wide text-ink-2">Plyntiq Intelligence · calculated from your logs, not AI</p>
      <h3 id="insight-title" className="mt-1 text-lg font-bold leading-snug">{insight.summary}</h3>
      {insight.flags.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {insight.flags.map((f) => (
            <Flag key={f.code} tone="warn">{f.message}</Flag>
          ))}
        </div>
      )}
      <p className="mt-3 text-sm"><span className="font-semibold">Next:</span> {insight.nextStep}</p>
      <details className="mt-3 text-sm">
        <summary className="cursor-pointer font-semibold text-accent">What this can and can't tell you</summary>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-ink-2">
          {insight.limitations.map((l) => <li key={l}>{l}</li>)}
        </ul>
      </details>
    </section>
  );
}

function BeforeAfter({ performance, training, metric, unit }: { performance: Point[]; training: Point[]; metric: Metric; unit: string }) {
  const [splitIndex, setSplitIndex] = useState(() => Math.max(1, Math.ceil(performance.length / 2)));
  const sliderId = useId();
  if (performance.length < 2) {
    return (
      <section className="rounded-2xl border border-line bg-surface p-5">
        <h3 className="font-bold">Before and after</h3>
        <p className="mt-1 text-sm text-ink-2">Log at least two {metric.meta.label} tests to compare a before and an after period.</p>
      </section>
    );
  }
  const idx = Math.min(Math.max(1, splitIndex), performance.length - 1);
  const splitT = performance[idx]!.t;
  const r = comparePeriods(performance, training, splitT, metric.meta.better);
  const d = metric.meta.decimals;
  return (
    <section className="rounded-2xl border border-line bg-surface p-5" aria-labelledby={`${sliderId}-t`}>
      <h3 id={`${sliderId}-t`} className="font-bold">Before and after</h3>
      <label htmlFor={sliderId} className="mt-3 block text-sm text-ink-2">
        After period starts on <span className="tabular font-semibold text-ink">{shortDate(performance[idx]!.date)}</span>
      </label>
      <input
        id={sliderId}
        type="range"
        min={1}
        max={performance.length - 1}
        step={1}
        value={idx}
        onChange={(e) => setSplitIndex(Number(e.target.value))}
        aria-valuetext={`After period starts ${performance[idx]!.date}`}
        className="mt-2 h-11 w-full accent-accent"
      />
      <div className="mt-2 grid grid-cols-2 gap-3">
        <PeriodBox title="Before" s={r.baseline} d={d} unit={unit} />
        <PeriodBox title="After" s={r.current} d={d} unit={unit} />
      </div>
      {r.absolute !== null && r.percent !== null && r.direction && (
        <p className="tabular mt-3 text-sm">
          <Direction direction={r.direction} /> Average {r.absolute >= 0 ? "+" : "−"}{formatValue(Math.abs(r.absolute), d)} {unit} ({r.percent >= 0 ? "+" : "−"}{formatValue(Math.abs(r.percent), 1)}%), with {r.trainingBetween} training {r.trainingBetween === 1 ? "point" : "points"} between the two periods.
        </p>
      )}
      {r.flags.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-2">{r.flags.map((f) => <Flag key={f.code} tone="warn">{f.message}</Flag>)}</div>
      )}
    </section>
  );
}

function PeriodBox({ title, s, d, unit }: { title: string; s: { count: number; mean: number | null; from: string | null; to: string | null }; d: number; unit: string }) {
  return (
    <div className="rounded-xl bg-surface-2 p-3">
      <p className="text-xs font-semibold text-ink-2">{title}</p>
      <p className="tabular text-xl font-bold">{s.mean === null ? "–" : `${formatValue(s.mean, d)} ${unit}`}</p>
      <p className="text-xs text-ink-2">
        {s.count} {s.count === 1 ? "test" : "tests"}{s.from ? `, ${shortDate(s.from)}–${shortDate(s.to!)}` : ""}
      </p>
    </div>
  );
}
