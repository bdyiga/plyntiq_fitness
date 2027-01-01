import { isTrainingOnly, POSITIONS_BY_ID, type SportPositionId } from "@plyntiq/shared";
import { useMemo, useState } from "react";
import { Link } from "react-router";
import { PositionLadder, ReadinessBreakdown, ReadinessRing, ScoreSteps, TrustPanel } from "../components/Readiness";
import { ScoreHistory, ScoreList } from "../components/ScoreHistory";
import { ButtonLink, EmptyState, PageHeader, ShowMore, Skeleton } from "../components/ui";
import { buildHistory, buildReadiness, readinessTarget, useSportTests } from "../lib/readiness";
import { useMe } from "../lib/use-me";
import { useTrainingData } from "../lib/use-training-data";

/** Selection readiness: one number for how close the athlete's tests are to what their position needs. */
export function ReadinessPage() {
  const { data: me } = useMe();
  const saved = me?.profile ?? null;
  const { data, isPending } = useTrainingData();
  const sportTests = useSportTests(saved?.primarySportId);
  /** A position being tried out here; the saved profile never changes. */
  const [trying, setTrying] = useState<SportPositionId | null>(null);

  const profile = useMemo(() => (saved && trying ? { ...saved, positionId: trying } : saved), [saved, trying]);
  const report = useMemo(
    () => (profile && data && sportTests.data ? buildReadiness(profile, data.assessments, sportTests.data, data.today) : null),
    [profile, data, sportTests.data],
  );

  const history = useMemo(
    () => (profile && data && sportTests.data ? buildHistory(profile, data.assessments, sportTests.data, data.today) : []),
    [profile, data, sportTests.data],
  );

  if (!profile || !saved) return null;
  if (isTrainingOnly(saved.primarySportId)) return <NoSportReadiness />;
  const target = readinessTarget(profile);
  const weakest = report?.tests.filter((t) => t.status === "scored" && !t.met).sort((a, b) => a.score! - b.score!)[0];
  const pick = (id: SportPositionId) => setTrying(id === saved.positionId ? null : id);

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      <div className="lg:col-span-12"><PageHeader title="Ready" /></div>
      {isPending || sportTests.isPending ? (
        <Skeleton className="h-80 rounded-[22px] lg:col-span-12" />
      ) : sportTests.isError || !report || !data || !sportTests.data ? (
        <div className="lg:col-span-12"><EmptyState title="Couldn't load the benchmarks">Please try again in a moment.</EmptyState></div>
      ) : (
        <>
          <section aria-label="Your score" className="night-grid flex items-center gap-[18px] rounded-[22px] bg-night p-[18px] text-night-ink lg:col-span-5 lg:flex-col lg:justify-center lg:py-6 lg:text-center">
            <ReadinessRing score={report.score} size={120} className="lg:h-[168px] lg:w-[168px]" />
            <div className="grid min-w-0 justify-items-start gap-1 lg:justify-items-center">
              <p className="text-xl font-bold leading-tight">
                {report.status === "ready" ? `Ready ${target.line}` : report.status === "choose_benchmarks" ? "Choose your benchmarks to get a score" : report.status === "no_benchmarks" ? "No benchmark for your position yet" : "Almost there: a few more tests"}
              </p>
              {target.position && <p className="text-night-ink-2">{trying ? `Trying ${target.position}` : target.position}</p>}
              {trying ? (
                <button type="button" onClick={() => setTrying(null)} className="min-h-11 text-[15px] font-bold text-sand underline underline-offset-4">
                  {saved.positionId ? `Back to ${POSITIONS_BY_ID[saved.positionId]?.name}` : "Stop trying"}
                </button>
              ) : (
                <Link to="/card" className="inline-flex min-h-11 items-center text-[15px] font-bold text-sand">See your athlete card</Link>
              )}
            </div>
          </section>

          <section aria-labelledby="by-test" className="rounded-[22px] border border-line bg-surface p-[18px] lg:col-span-7">
            <h2 id="by-test" className="text-xl font-extrabold tracking-tight">
              {weakest ? `Biggest gap: ${weakest.test.name}` : report.status === "ready" ? "Benchmark met on every test" : "Test by test"}
            </h2>
            {report.status !== "ready" && <p className="mt-1.5 font-semibold">{report.nextStep}</p>}
            <div className="mb-5 mt-3"><ButtonLink to="/assessments/new" arrow className="w-full sm:w-auto">Log a test</ButtonLink></div>
            <ReadinessBreakdown report={report} results={data.assessments} />
          </section>

          {(report.status === "choose_benchmarks" || !saved.positionId) && (
            <p className="rounded-2xl bg-highlight px-4 py-3 text-sm font-semibold lg:col-span-12">
              {report.status === "choose_benchmarks" ? "Choose men's or women's benchmarks" : "Add your position and level"} in your <Link to="/onboarding" className="font-bold underline">profile</Link>.
            </p>
          )}

          {history.length > 0 && (
            <section aria-label="Score over time" className="rounded-[22px] border border-line bg-surface p-[18px] lg:col-span-12">
              <ScoreHistory history={history} today={data.today} />
              <ShowMore>
                <ScoreList history={history} today={data.today} />
                <p>Each score uses only the tests logged by that day, and the benchmarks for {trying ? "the position you're trying" : "your position and level now"}. It holds until the next test that counts. A way of measuring counts once there are three tests with it.</p>
              </ShowMore>
            </section>
          )}

          <div className="empty:hidden lg:col-span-12"><PositionLadder profile={profile} sportTests={sportTests.data} report={report} positionId={profile.positionId} onPick={pick} /></div>
          <details className="group lg:col-span-12">
            <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 rounded-[22px] border border-line bg-surface px-[18px] py-3 text-lg font-extrabold tracking-tight focus:outline-none focus-visible:ring-2 focus-visible:ring-accent [&::-webkit-details-marker]:hidden">
              How the score works and how far to trust it
              <svg viewBox="0 0 12 12" aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-accent transition-transform duration-200 group-open:rotate-180" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M2 4l4 4 4-4" />
              </svg>
            </summary>
            <div className="mt-4 grid gap-4">
              <ScoreSteps report={report} results={data.assessments} />
              <TrustPanel report={report} />
            </div>
          </details>
        </>
      )}
    </div>
  );
}

/**
 * "No sport, just training": there are no players to compare with, so the
 * page says how to turn readiness on instead of showing an empty score.
 */
function NoSportReadiness() {
  return (
    <section aria-labelledby="no-sport" className="night-grid grid justify-items-start gap-3 rounded-[22px] bg-night p-6 text-night-ink">
      <h1 id="no-sport" className="text-2xl font-extrabold tracking-[-0.03em]">Readiness needs a sport</h1>
      <p className="max-w-prose text-night-ink-2">
        It compares your sprint and jump with players in your sport. You're set to just training, so your tests are tracked on their own instead.
      </p>
      <div className="flex flex-wrap gap-3">
        <ButtonLink to="/performance" variant="night" arrow>See your progress</ButtonLink>
        <Link to="/onboarding" className="inline-flex min-h-11 items-center text-[15px] font-bold text-sand underline underline-offset-4">Pick a sport</Link>
      </div>
    </section>
  );
}
