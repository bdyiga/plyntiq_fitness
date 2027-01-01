import { inWindow } from "@plyntiq/analytics";
import { isTrainingOnly } from "@plyntiq/shared";
import { useMemo, useState } from "react";
import { Link } from "react-router";
import { ChangeText, changeOf, METRIC_NAMES, MetricChart, WeekBars } from "../components/charts";
import { LoggedNotice } from "../components/QuickLog";
import { ReadinessCard } from "../components/Readiness";
import { NextStep } from "../components/ScoreHistory";
import { ButtonLink, EmptyState, PageHeader, Segmented, Skeleton } from "../components/ui";
import { formatValue, metaFor, PERFORMANCE_METRICS, periodEnd, periodStart, TRAINING_METRICS, type Metric, type TrainingData } from "../lib/metrics";
import { buildReadiness, nextMove, readinessTarget, trainingMove, useSportTests } from "../lib/readiness";
import { useMe } from "../lib/use-me";
import { useTrainingData } from "../lib/use-training-data";

const RANGES = [
  { id: "4", label: "4 wk" },
  { id: "8", label: "8 wk" },
  { id: "12", label: "12 wk" },
] as const;
type RangeId = (typeof RANGES)[number]["id"];
const WEEK_MS = 7 * 86_400_000;

export function DashboardPage() {
  const { data: me } = useMe();
  const { data, isPending, isFetching, isError } = useTrainingData();
  const [range, setRange] = useState<RangeId>("12");
  const profile = me?.profile ?? null;
  // "No sport, just training" has no readiness score, so Home opens on the training log instead.
  const trainingOnly = isTrainingOnly(profile?.primarySportId);
  const sportTests = useSportTests(profile?.primarySportId);
  const report = useMemo(
    () => (profile && data && sportTests.data ? buildReadiness(profile, data.assessments, sportTests.data, data.today) : null),
    [profile, data, sportTests.data],
  );
  if (!me || !profile) return null;
  const empty = data && data.workouts.length + data.assessments.length + data.conditioning.length === 0;

  return (
    <div className="space-y-4">
      <PageHeader title="Home" />
      {trainingOnly ? (
        isPending ? <Skeleton className="h-[68px] rounded-[22px]" /> : data ? <NextStep move={trainingMove(data)} /> : null
      ) : isPending || sportTests.isPending ? (
        <Skeleton className="h-80 rounded-[22px]" />
      ) : report && data ? (
        <>
          <NextStep move={nextMove(report, profile, data.today)} />
          {/* The score over time lives on Ready, so Home keeps to the ring and the tests. */}
          <ReadinessCard report={report} history={[]} today={data.today} target={readinessTarget(profile)} />
        </>
      ) : (
        // No benchmarks to read (offline, or the catalog didn't load): the training half still works.
        <section className="night-grid flex flex-wrap items-center justify-between gap-4 rounded-[22px] bg-night p-[18px] text-night-ink">
          <p aria-hidden="true" className="text-2xl font-extrabold tracking-[-0.03em]">{me.user.name}</p>
          <ButtonLink to="/log" variant="night" arrow>Log a session</ButtonLink>
        </section>
      )}

      {isPending ? (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-36" />)}</div>
      ) : isError || !data ? (
        <EmptyState title="We couldn't load your training data">Please refresh the page.</EmptyState>
      ) : empty ? (
        <EmptyState title="Your graphs fill in as you log">
          Start with a <Link to="/log" className="font-semibold text-accent underline">workout</Link> and a{" "}
          <Link to="/assessments/new" className="font-semibold text-accent underline">sprint or jump test</Link>.
        </EmptyState>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-xl font-extrabold tracking-tight">Your numbers</h2>
            <Segmented label="Comparison period" options={RANGES} value={range} onChange={setRange} />
          </div>
          <Overview data={data} weeks={Number(range)} />
          <ButtonLink to="/log" wide>Log a workout</ButtonLink>
        </>
      )}
      <LoggedNotice score={isFetching ? undefined : (report?.score ?? null)} />
    </div>
  );
}

/**
 * The four numbers that matter, each with its change over the period. The
 * comparison of training and tests lives on Progress, and the 12-week
 * calendar on History, so Home doesn't repeat them.
 */
function Overview({ data, weeks }: { data: TrainingData; weeks: number }) {
  const from = periodStart(data.today, String(weeks) as RangeId);
  const to = periodEnd(data.today);

  const perWeek = useMemo(() => {
    const today = Date.parse(`${data.today}T00:00:00Z`);
    const perWeek = Array.from({ length: weeks }, () => 0);
    for (const date of [...data.workouts.map((w) => w.workoutDate), ...data.conditioning.map((c) => c.sessionDate)]) {
      const t = Date.parse(`${date}T00:00:00Z`);
      if (t < from || t > to) continue;
      perWeek[weeks - 1 - Math.min(weeks - 1, Math.max(0, Math.floor((today - t) / WEEK_MS)))]! += 1;
    }
    return perWeek;
  }, [data, from, to, weeks]);
  const sessions = perWeek.reduce((a, b) => a + b, 0);

  return (
    <>
      <section aria-label="Performance highlights" className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
        {[TRAINING_METRICS[0]!, ...PERFORMANCE_METRICS].map((m) => <Tile key={m.id} metric={m} data={data} from={from} to={to} />)}
        <div className={tile}>
          <p className="text-sm font-bold text-ink-2">Sessions</p>
          <p className="mt-0.5 whitespace-nowrap text-[31px] font-extrabold leading-tight tracking-[-0.04em]">
            {formatValue(sessions / weeks, 1)} <span className="text-[15px] font-bold tracking-normal text-ink-2">a week</span>
          </p>
          <p className="tabular text-sm font-bold text-ink-2">{sessions} in {weeks} weeks</p>
          <WeekBars counts={perWeek} />
        </div>
      </section>
    </>
  );
}

const tile = "block min-w-0 rounded-[22px] border border-line bg-surface px-3.5 pb-3 pt-3.5";

function Tile({ metric, data, from, to }: { metric: Metric; data: TrainingData; from: number; to: number }) {
  const all = metric.series(data);
  const points = inWindow(all, from, to);
  const latest = all.at(-1);
  const change = changeOf(metric, points);
  return (
    <Link to="/performance" className={`${tile} transition-colors duration-150 hover:bg-surface-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent`}>
      <p className="text-sm font-bold text-ink-2">
        {METRIC_NAMES[metric.id]}
        {latest && <span className="font-semibold"> · latest</span>}
      </p>
      {latest ? (
        <>
          <p className="mt-0.5 whitespace-nowrap text-[31px] font-extrabold leading-tight tracking-[-0.04em]">
            {formatValue(latest.value, metric.meta.decimals)} <span className="text-[15px] font-bold tracking-normal text-ink-2">{metaFor(metric, data).unit}</span>
          </p>
          <ChangeText change={change} metric={metric} className={change && change.direction !== "same" ? (change.direction === "better" ? "text-up" : "text-down") : "text-ink-2"} />
          <MetricChart spark metric={metric} points={points} height={46} />
        </>
      ) : (
        <p className="mt-2 text-sm text-ink-2">Nothing logged yet</p>
      )}
    </Link>
  );
}
