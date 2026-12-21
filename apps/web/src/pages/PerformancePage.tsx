import { Link } from "react-router";
import { TranslationExplorer } from "../components/TranslationExplorer";
import { EmptyState, Skeleton } from "../components/ui";
import { useMe } from "../lib/use-me";
import { useTrainingData } from "../lib/use-training-data";

export function PerformancePage() {
  const { data: me } = useMe();
  const { data, isPending, isError } = useTrainingData();
  return (
    <div className="space-y-6">
      <header>
        <p className="text-sm font-semibold text-ink-2">Performance Translation</p>
        <h1 className="mt-1 text-3xl font-bold tracking-tight sm:text-4xl">How is your training translating into performance?</h1>
      </header>
      {isPending ? (
        <div className="space-y-3"><Skeleton className="h-12" /><Skeleton className="h-72" /></div>
      ) : isError || !data ? (
        <EmptyState title="We couldn't load your training data">Please refresh the page.</EmptyState>
      ) : data.assessments.length === 0 && data.workouts.length === 0 ? (
        <EmptyState title="Nothing to compare yet">
          Log a few workouts and a <Link to="/assessments/new" className="font-semibold text-accent underline">sprint or jump test</Link> to start.
        </EmptyState>
      ) : (
        <TranslationExplorer data={data} initialGoal={me?.profile?.primaryGoalId ?? "acceleration"} />
      )}
    </div>
  );
}
