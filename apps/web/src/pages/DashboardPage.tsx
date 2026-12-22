import { compareTrainingAndPerformance, describeChange, inWindow, type Point } from "@plyntiq/analytics";
import { ATHLETIC_GOALS, POSITIONS_BY_ID, SPORTS } from "@plyntiq/shared";
import { useMemo, useState } from "react";
import { Link } from "react-router";
import { Line, LineChart, ResponsiveContainer, YAxis } from "recharts";
import { ReadinessCard } from "../components/Readiness";
import { Direction, InsightPanel } from "../components/TranslationExplorer";
import { ButtonLink, EmptyState, Segmented, Skeleton } from "../components/ui";
import { formatTrainingDate } from "../lib/format";
import {
  formatValue,
  GOAL_DEFAULTS,
  metaFor,
  PERFORMANCE_METRICS,
  periodEnd,
  periodStart,
  shortDate,
  TRAINING_METRICS,
  type Metric,
  type TrainingData,
} from "../lib/metrics";
import { buildReadiness, readinessTarget, useSportTests, type ReadinessProfile } from "../lib/readiness";
import { useMe } from "../lib/use-me";
import { useTrainingData } from "../lib/use-training-data";

const RANGES = [
  { id: "4", label: "4 wk" },
  { id: "8", label: "8 wk" },
  { id: "12", label: "12 wk" },
] as const;
type RangeId = (typeof RANGES)[number]["id"];

export function DashboardPage() {
  const { data: me } = useMe();
  const { data, isPending } = useTrainingData();
  const [range, setRange] = useState<RangeId>("8");
  if (!me?.profile) return null;
  const profile = me.profile;
  const goal = ATHLETIC_GOALS.find((g) => g.id === profile.primaryGoalId);
  const sport = SPORTS.find((s) => s.id === profile.primarySportId);
  const position = profile.positionId ? POSITIONS_BY_ID[profile.positionId] : null;

  return (
    <div className="space-y-8">
      <header className="night-grid relative overflow-hidden rounded-3xl bg-night p-6 text-night-ink sm:p-8">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-night-line">
              {[sport?.name, position?.name].filter(Boolean).join(" · ") || "Your dashboard"}
            </p>
            <h1 className="mt-2 text-3xl font-extrabold tracking-[-0.03em] sm:text-5xl">{me.user.name}</h1>
            <p className="mt-2 text-night-ink-2">
              Goal: <span className="font-bold text-night-ink">{goal?.name}</span>{" "}
              <Link to="/onboarding" className="text-sm font-semibold text-sand underline underline-offset-2">Change</Link>
            </p>
          </div>
          <ButtonLink to="/log" variant="night" arrow>Log a session</ButtonLink>
        </div>
      </header>

      <div className="flex justify-end">
        <Segmented label="Comparison period" options={RANGES} value={range} onChange={setRange} />
      </div>

      {isPending || !data ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-32" />)}</div>
      ) : data.workouts.length + data.assessments.length + data.conditioning.length === 0 ? (
        <EmptyState title="Your dashboard fills in as you log">
          Start with a <Link to="/workouts/new" className="font-semibold text-accent underline">workout</Link> and a{" "}
          <Link to="/assessments/new" className="font-semibold text-accent underline">sprint or jump test</Link>.
        </EmptyState>
      ) : (
        <>
          <DashboardReadiness profile={profile} data={data} />
          <Overview data={data} weeks={Number(range)} goalId={profile.primaryGoalId} />
        </>
      )}
    </div>
  );
}

/** The readiness card, once the sport's benchmarks have loaded. Hidden if they can't load. */
function DashboardReadiness({ profile, data }: { profile: ReadinessProfile; data: TrainingData }) {
  const sportTests = useSportTests(profile.primarySportId);
  const report = useMemo(
    () => (sportTests.data ? buildReadiness(profile, data.assessments, sportTests.data, data.today) : null),
    [profile, data, sportTests.data],
  );
  if (!report) return null;
  return <ReadinessCard report={report} target={readinessTarget(profile)} />;
}

function Overview({ data, weeks, goalId }: { data: TrainingData; weeks: number; goalId: keyof typeof GOAL_DEFAULTS }) {
  const from = periodStart(data.today, String(weeks) as "4" | "8" | "12");
  const to = periodEnd(data.today);
  const squat = TRAINING_METRICS[0]!;
  const [sprint, jump] = PERFORMANCE_METRICS as [Metric, Metric];

  const { insight, sessions, prevSessions } = useMemo(() => {
    const def = GOAL_DEFAULTS[goalId];
    const t = TRAINING_METRICS.find((m) => m.id === def.training)!;
    const p = PERFORMANCE_METRICS.find((m) => m.id === def.performance)!;
    const insight = compareTrainingAndPerformance(inWindow(t.series(data), from, to), inWindow(p.series(data), from, to), metaFor(t, data), metaFor(p, data));
    const span = to - from;
    const dates = [...data.workouts.map((w) => w.workoutDate), ...data.conditioning.map((c) => c.sessionDate)].map((d) => Date.parse(`${d}T00:00:00Z`));
    return {
      insight,
      sessions: dates.filter((t) => t >= from && t <= to).length,
      prevSessions: dates.filter((t) => t >= from - span && t < from).length,
    };
  }, [data, from, to, goalId]);

  const recent = [
    ...data.workouts.map((w) => ({ date: w.workoutDate, title: "Strength workout", text: `${w.sets.length} sets`, to: `/workouts/${w.id}/edit` })),
    ...data.conditioning.map((c) => ({ date: c.sessionDate, title: "Conditioning", text: `${Math.round(c.durationS / 60)} min · RPE ${c.sessionRpe}`, to: `/conditioning/${c.id}/edit` })),
    ...data.assessments.map((a) => ({ date: a.assessedOn, title: a.definitionId === "sprint_20m" ? "20 m sprint" : "Vertical jump", text: `${a.value} ${a.unit}`, to: `/assessments/${a.id}/edit` })),
  ]
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 6);

  return (
    <>
      <section aria-label="Performance highlights" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Highlight metric={squat} data={data} from={from} to={to} weeks={weeks} link="/performance" />
        <Highlight metric={sprint} data={data} from={from} to={to} weeks={weeks} link="/history?tab=assessments" />
        <Highlight metric={jump} data={data} from={from} to={to} weeks={weeks} link="/history?tab=assessments" />
        <div className="rounded-2xl border border-line bg-surface p-4">
          <p className="text-sm font-semibold text-ink-2">Training consistency</p>
          <p className="tabular mt-1 text-4xl font-extrabold tracking-[-0.03em]">
            {formatValue(sessions / weeks, 1)} <span className="text-base font-semibold text-ink-2">sessions / week</span>
          </p>
          <p className="tabular mt-1 text-sm text-ink-2">
            {sessions} in the last {weeks} weeks, {prevSessions} in the {weeks} before
          </p>
        </div>
      </section>

      <section aria-labelledby="translation-preview" className="space-y-3">
        <div className="flex items-baseline justify-between gap-3">
          <h2 id="translation-preview" className="text-xl font-extrabold tracking-tight">Performance Translation</h2>
          <Link to="/performance" className="text-sm font-semibold text-accent underline">Open the explorer</Link>
        </div>
        <InsightPanel insight={insight} />
      </section>

      <section aria-labelledby="recent" className="space-y-3">
        <div className="flex items-baseline justify-between gap-3">
          <h2 id="recent" className="text-xl font-extrabold tracking-tight">Recent activity</h2>
          <Link to="/log" className="text-sm font-semibold text-accent underline">Log something</Link>
        </div>
        <ul className="divide-y divide-line rounded-2xl border border-line bg-surface">
          {recent.map((r) => (
            <li key={r.to}>
              <Link to={r.to} className="flex min-h-14 items-center justify-between gap-3 px-4 py-3 hover:bg-surface-2">
                <span>
                  <span className="block font-semibold">{r.title}</span>
                  <span className="tabular block text-sm text-ink-2">{r.text}</span>
                </span>
                <span className="text-sm text-ink-2">{formatTrainingDate(r.date)}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

function Highlight({ metric, data, from, to, weeks, link }: { metric: Metric; data: TrainingData; from: number; to: number; weeks: number; link: string }) {
  const unit = metaFor(metric, data).unit;
  const all = metric.series(data);
  const pts: Point[] = inWindow(all, from, to);
  const latest = all.at(-1);
  const change = pts.length >= 2 ? describeChange(pts[0]!, pts.at(-1)!, metric.meta.better) : null;
  const label = metric.meta.label.charAt(0).toUpperCase() + metric.meta.label.slice(1);
  return (
    <Link to={link} className="block rounded-2xl border border-line bg-surface p-4 transition-colors duration-150 hover:bg-surface-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent">
      <p className="text-sm font-semibold text-ink-2">{label}</p>
      {latest ? (
        <>
          <p className="tabular mt-1 text-4xl font-extrabold tracking-[-0.03em]">
            {formatValue(latest.value, metric.meta.decimals)} <span className="text-base font-semibold text-ink-2">{unit}</span>
          </p>
          <p className="tabular mt-1 text-sm">
            {change ? (
              <>
                <Direction direction={change.direction} /> {change.percent >= 0 ? "+" : "−"}
                {formatValue(Math.abs(change.percent), 1)}% over {weeks} weeks
              </>
            ) : (
              <span className="text-ink-2">Latest {shortDate(latest.date)}. Not enough in {weeks} weeks to compare.</span>
            )}
          </p>
          {pts.length >= 2 && (
            <div className="mt-2 h-10" aria-hidden="true">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={pts.map((p) => ({ v: p.value }))} margin={{ top: 4, right: 2, bottom: 2, left: 2 }}>
                  <YAxis hide domain={["auto", "auto"]} reversed={metric.meta.better === "lower"} />
                  <Line type="monotone" dataKey="v" stroke="var(--p-accent)" strokeWidth={2} dot={false} isAnimationActive={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </>
      ) : (
        <p className="mt-2 text-sm text-ink-2">Nothing logged yet.</p>
      )}
    </Link>
  );
}
