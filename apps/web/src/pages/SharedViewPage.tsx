import {
  ASSESSMENT_DEFINITIONS,
  ATHLETE_STATUSES,
  ATHLETIC_GOALS,
  BENCHMARK_SEXES,
  COMPETITION_LEVELS,
  isTrainingOnly,
  SPORT_POSITIONS,
  SPORTS,
  type SharedViewDto,
} from "@plyntiq/shared";
import type { Point, ReadinessReport } from "@plyntiq/analytics";
import { useQuery } from "@tanstack/react-query";
import { useMemo, type ReactNode } from "react";
import { useParams } from "react-router";
import { AthleteCard, CameraProofList } from "../components/AthleteCard";
import { MetricChart } from "../components/charts";
import { ReadinessBreakdown, ReadinessRing } from "../components/Readiness";
import { Card, Wordmark } from "../components/ui";
import { api, ApiRequestError, queryKeys } from "../lib/api";
import { formatDuration, formatNumber, formatTrainingDate, localToday, methodLabel } from "../lib/format";
import { bestCameraSprint, cardSubtitle } from "../lib/athlete-card";
import { PERFORMANCE_METRICS } from "../lib/metrics";
import { buildReadiness, percent, readinessTarget, useSportTests } from "../lib/readiness";
import { CONDITIONING_TYPE_LABELS } from "./ConditioningFormPage";

/**
 * The read-only page a coach opens from an athlete's share link. It needs no
 * account and shows only what the athlete chose to share.
 */
export function SharedViewPage() {
  const token = useParams().token ?? "";
  const { data, error, isLoading } = useQuery({
    queryKey: queryKeys.sharedView(token),
    queryFn: () => api.sharedView(token),
    retry: false,
  });

  return (
    <div className="paper-grid min-h-screen bg-bg">
    <main className="mx-auto max-w-2xl space-y-6 px-4 py-8">
      <Wordmark />
      {isLoading ? (
        <p className="text-ink-2">Loading…</p>
      ) : error || !data ? (
        <Card>
          <h1 className="text-xl font-semibold">This link isn't available</h1>
          <p className="mt-2 text-ink-2">
            {error instanceof ApiRequestError && error.status === 404
              ? "The athlete may have turned it off, or it has expired. Ask them for a new link."
              : error instanceof ApiRequestError && error.status === 429
                ? "Too many links were opened from your network. Wait a minute, then open it again."
                : "Something went wrong. Please try again later."}
          </p>
        </Card>
      ) : (
        <SharedView data={data} />
      )}
    </main>
    </div>
  );
}

const name = <T extends { id: string; name: string }>(list: readonly T[], id: string | null) =>
  list.find((x) => x.id === id)?.name ?? null;

function SharedView({ data }: { data: SharedViewDto }) {
  const p = data.profile;
  const report = useSharedReadiness(p, data.assessments);
  const sprint =
    bestCameraSprint(data.assessments ?? []) ??
    bestCameraSprint((data.cameraProof ?? []).map(({ value, assessedOn, fps, slowMotion, precisionS }) => ({ definitionId: "sprint_20m", value, assessedOn, camera: { fps, slowMotion, precisionS } })));
  return (
    <>
      {data.cameraProof ? (
        <>
          <AthleteCard
            card={{
              name: data.athleteName,
              subtitle: p ? cardSubtitle(p) : "",
              sprint,
              readiness: p && report?.score != null ? { score: report.score, line: readinessTarget(p).line } : null,
            }}
          />
          <p className="text-sm text-ink-2">
            Shared with {data.label} · read-only · link lasts until {formatTrainingDate(data.expiresAt.slice(0, 10))}
          </p>
        </>
      ) : (
        <header className="night-grid rounded-3xl bg-night p-6 text-night-ink">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-night-line">Athlete card · read-only</p>
          <h1 className="mt-2 text-3xl font-extrabold tracking-[-0.03em]">{data.athleteName}</h1>
          <p className="mt-2 text-sm text-night-ink-2">
            Shared with {data.label} · link lasts until {formatTrainingDate(data.expiresAt.slice(0, 10))}
          </p>
        </header>
      )}

      {p && (
        <Section title="Profile">
          <dl className="grid grid-cols-2 gap-2 text-sm">
            <Item label="Sport" value={name(SPORTS, p.primarySportId)} />
            {isTrainingOnly(p.primarySportId) ? (
              // No sport: position, team and benchmark questions were never asked.
              <Item label="Goal" value={name(ATHLETIC_GOALS, p.primaryGoalId)} />
            ) : (
              <>
                <Item label="Position" value={name(SPORT_POSITIONS, p.positionId)} />
                <Item label="Goal" value={name(ATHLETIC_GOALS, p.primaryGoalId)} />
                <Item label="Status" value={p.athleteStatus ? ATHLETE_STATUSES[p.athleteStatus] : null} />
                <Item label="Level" value={p.competitionLevel ? COMPETITION_LEVELS[p.competitionLevel] : null} />
                <Item label="Compared with" value={p.benchmarkSex ? BENCHMARK_SEXES[p.benchmarkSex] : null} />
              </>
            )}
          </dl>
        </Section>
      )}

      {p && report && report.status !== "no_benchmarks" && report.status !== "choose_benchmarks" && <SharedReadiness profile={p} report={report} results={data.assessments ?? []} />}

      {data.cameraProof && (
        <Section title="Camera-timed sprints">
          <p className="mb-3 text-sm text-ink-2">
            Each time was read from two frames of the athlete's video: the first movement and the chest crossing 20 m. Check the frames yourself.
          </p>
          <CameraProofList proofs={data.cameraProof} />
        </Section>
      )}

      {data.assessments && (
        <Section title="Sprint and jump results">
          {data.assessments.length === 0 ? (
            <Empty />
          ) : (
            <>
              <TestTrends results={data.assessments} />
              <Latest items={data.assessments} noun="results">
                {(a) => (
                  <>
                    <span className="font-medium">{name(ASSESSMENT_DEFINITIONS, a.definitionId)}</span>:{" "}
                    {formatNumber(a.value)} {a.unit} · {methodLabel(a.method)}
                    <span className="block text-ink-2">{formatTrainingDate(a.assessedOn)}</span>
                  </>
                )}
              </Latest>
            </>
          )}
        </Section>
      )}

      {data.workouts && (
        <Section title="Strength workouts">
          {data.workouts.length === 0 ? (
            <Empty />
          ) : (
            <Latest items={data.workouts} noun="workouts">
              {(w) => (
                <>
                  <p className="font-medium">{formatTrainingDate(w.workoutDate)}</p>
                  <ul className="text-ink-2">
                    {w.sets.map((s, j) => (
                      <li key={j}>
                        {/* A set with no added load is bodyweight, not "0 kg". */}
                        {s.exerciseName}: {s.reps} × {s.loadValue > 0 ? `${formatNumber(s.loadValue)} ${s.loadUnit}` : "bodyweight"}
                        {s.rpe != null && ` @ RPE ${s.rpe}`}
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </Latest>
          )}
        </Section>
      )}

      {data.conditioning && (
        <Section title="Conditioning">
          {data.conditioning.length === 0 ? (
            <Empty />
          ) : (
            <Latest items={data.conditioning} noun="sessions">
              {(s) => (
                <>
                  <span className="font-medium">{CONDITIONING_TYPE_LABELS[s.type]}</span>: {formatDuration(s.durationS)}
                  {s.distanceValue != null && ` · ${formatNumber(s.distanceValue)} ${s.distanceUnit}`} · session RPE{" "}
                  {s.sessionRpe}
                  <span className="block text-ink-2">{formatTrainingDate(s.sessionDate)}</span>
                </>
              )}
            </Latest>
          )}
        </Section>
      )}

      <p className="text-xs text-ink-2">
        Shows the most recent records the athlete chose to share. Their private notes are not included.
      </p>
    </>
  );
}

/**
 * Readiness is worked out from the profile and test results, so it shows only
 * when the athlete shared both. It's calculated in the browser from what the
 * link already returns; nothing extra is shared.
 */
function useSharedReadiness(profile: SharedViewDto["profile"], assessments: SharedViewDto["assessments"]) {
  const sportTests = useSportTests(profile && assessments ? profile.primarySportId : undefined);
  return useMemo(
    () => (profile && assessments && sportTests.data ? buildReadiness(profile, assessments, sportTests.data, localToday()) : null),
    [profile, assessments, sportTests.data],
  );
}

function SharedReadiness({ profile, report, results }: { profile: NonNullable<SharedViewDto["profile"]>; report: ReadinessReport; results: NonNullable<SharedViewDto["assessments"]> }) {
  const target = readinessTarget(profile);
  return (
    <Section title="Selection readiness">
      <div className="mb-4 flex items-center gap-4">
        <ReadinessRing score={report.score} size={88} tone="default" />
        <p className="text-sm">
          {report.score !== null ? (
            <>
              <span className="tabular text-lg font-bold">{percent(report.score)}% ready</span> {target.line}
              {target.position ? `, as ${target.position.toLowerCase()}` : ""}.
            </>
          ) : (
            "Not scored yet: some tests need more results measured the same way."
          )}
        </p>
      </div>
      <ReadinessBreakdown report={report} results={results} coachView />
    </Section>
  );
}

const SHOWN = 5;

/** The newest few records, with the rest one tap away, so the page opens on a summary. */
function Latest<T>({ items, noun, children }: { items: readonly T[]; noun: string; children: (item: T) => ReactNode }) {
  const row = (item: T, i: number) => <li key={i} className="py-2">{children(item)}</li>;
  return (
    <>
      <ul className="divide-y divide-line text-sm">{items.slice(0, SHOWN).map(row)}</ul>
      {items.length > SHOWN && (
        <details className="mt-1 text-sm">
          <summary className="min-h-11 cursor-pointer py-2.5 font-bold text-accent">Show all {items.length} {noun}</summary>
          <ul className="divide-y divide-line">{items.slice(SHOWN).map((item, i) => row(item, i + SHOWN))}</ul>
        </details>
      )}
    </>
  );
}

/** Each test's results over time, with its numbers and dates, above the list. */
function TestTrends({ results }: { results: NonNullable<SharedViewDto["assessments"]> }) {
  return (
    <div className="mb-3 grid gap-4">
      {PERFORMANCE_METRICS.map((metric) => {
        const own = results.filter((r) => r.definitionId === metric.id).sort((a, b) => a.assessedOn.localeCompare(b.assessedOn));
        if (own.length < 2) return null;
        const points: Point[] = own.map((r, i) => ({
          date: r.assessedOn,
          t: Date.parse(`${r.assessedOn}T00:00:00Z`),
          value: r.value,
          ref: { kind: "assessment", id: String(i) },
          method: r.method,
          detail: "",
        }));
        const first = own[0]!;
        const last = own.at(-1)!;
        return (
          <div key={metric.id}>
            <p className="text-sm font-bold">
              {name(ASSESSMENT_DEFINITIONS, metric.id)}: {formatNumber(first.value)} → {formatNumber(last.value)} {last.unit}
              <span className="font-semibold text-ink-2"> · {formatTrainingDate(first.assessedOn)} to {formatTrainingDate(last.assessedOn)}</span>
            </p>
            <MetricChart metric={metric} points={points} height={120} />
          </div>
        );
      })}
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card>
      <h2 className="mb-3 font-semibold">{title}</h2>
      {children}
    </Card>
  );
}

function Item({ label, value }: { label: string; value: string | null }) {
  return (
    <div>
      <dt className="text-ink-2">{label}</dt>
      <dd className="font-medium">{value ?? "Not set"}</dd>
    </div>
  );
}

function Empty() {
  return <p className="text-sm text-ink-2">Nothing logged yet.</p>;
}
