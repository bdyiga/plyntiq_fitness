import { useMemo } from "react";
import { Link } from "react-router";
import { ReadinessBreakdown, ReadinessCard, ReadinessMethod } from "../components/Readiness";
import { ButtonLink, EmptyState, PageHeader, Skeleton } from "../components/ui";
import { buildReadiness, readinessTarget, useSportTests } from "../lib/readiness";
import { useMe } from "../lib/use-me";
import { useTrainingData } from "../lib/use-training-data";

/** Selection readiness: one number for how close the athlete's tests are to what their position needs. */
export function ReadinessPage() {
  const { data: me } = useMe();
  const profile = me?.profile ?? null;
  const { data, isPending } = useTrainingData();
  const sportTests = useSportTests(profile?.primarySportId);

  const report = useMemo(
    () => (profile && data && sportTests.data ? buildReadiness(profile, data.assessments, sportTests.data, data.today) : null),
    [profile, data, sportTests.data],
  );

  if (!profile) return null;
  const target = readinessTarget(profile);

  return (
    <div className="space-y-6">
      <PageHeader title="Selection readiness">
        <div className="flex flex-wrap gap-2">
          <ButtonLink to="/card" variant="secondary">Your athlete card</ButtonLink>
          <ButtonLink to="/assessments/new" arrow>Log a test</ButtonLink>
        </div>
      </PageHeader>

      {isPending || sportTests.isPending ? (
        <Skeleton className="h-48" />
      ) : sportTests.isError || !report ? (
        <EmptyState title="Couldn't load the benchmarks">Please try again in a moment.</EmptyState>
      ) : (
        <>
          <ReadinessCard report={report} target={target} />
          {report.status === "choose_benchmarks" && (
            <p className="rounded-xl bg-highlight px-4 py-3 text-sm">
              Choose men's or women's benchmarks in your <Link to="/onboarding" className="font-semibold underline">profile</Link>.
              It's only used to pick which published numbers to compare you with.
            </p>
          )}
          {!profile.positionId && (
            <p className="rounded-xl bg-highlight px-4 py-3 text-sm">
              Add your position and level in your <Link to="/onboarding" className="font-semibold underline">profile</Link> so
              the score uses benchmarks for players like you.
            </p>
          )}
          <section aria-labelledby="by-test" className="space-y-3">
            <h2 id="by-test" className="text-xl font-extrabold tracking-tight">Test by test</h2>
            <ReadinessBreakdown report={report} />
          </section>
          <p className="text-sm">
            <span className="font-semibold">Next:</span> {report.nextStep}
          </p>
          <ReadinessMethod />
        </>
      )}
    </div>
  );
}
