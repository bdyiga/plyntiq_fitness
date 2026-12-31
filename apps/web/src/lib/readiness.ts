import { computeReadiness, DAY_MS, dayTime, isoDay, MIN_TESTS, readinessHistory, round, type ReadinessInput, type ReadinessPoint, type ReadinessReport, type TestReadiness } from "@plyntiq/analytics";
import {
  ASSESSMENT_DEFINITIONS,
  ASSESSMENT_METHODS,
  COMPETITION_LEVELS,
  isTrainingOnly,
  POSITIONS_BY_ID,
  SPORT_POSITIONS,
  SPORTS,
  type AssessmentMethod,
  type AthleteStatus,
  type BenchmarkSex,
  type CompetitionLevel,
  type SportId,
  type SportPositionId,
  type SportTestsDto,
} from "@plyntiq/shared";
import { useQuery } from "@tanstack/react-query";
import { api, queryKeys } from "./api";
import { formatValue, shortDate, type TrainingData } from "./metrics";

/** The profile fields readiness reads; the coach view's shared profile has the same shape. */
export interface ReadinessProfile {
  primarySportId: SportId;
  positionId: SportPositionId | null;
  athleteStatus: AthleteStatus | null;
  competitionLevel: CompetitionLevel | null;
  benchmarkSex: BenchmarkSex | null;
}

/**
 * The sport's test set, positions and reviewed benchmarks. The catalog route is public, so coach links can use it.
 * Not fetched for "No sport, just training", which has no benchmarks, so readiness stays off for it everywhere.
 */
export function useSportTests(sportId: string | undefined) {
  return useQuery({
    queryKey: queryKeys.sportTests(sportId ?? ""),
    queryFn: () => api.sportTests(sportId!),
    enabled: !!sportId && !isTrainingOnly(sportId),
    staleTime: 60 * 60_000,
  });
}

type Results = readonly { definitionId: string; assessedOn: string; valueCanonical: number; method: AssessmentMethod }[];

function readinessInput(profile: ReadinessProfile, results: Results, sportTests: SportTestsDto, today: string): ReadinessInput {
  const position = profile.positionId ? POSITIONS_BY_ID[profile.positionId] : undefined;
  const tests = sportTests.assessments.flatMap((id) => {
    const d = ASSESSMENT_DEFINITIONS.find((x) => x.id === id);
    return d ? [{ id: d.id, name: lowerFirst(d.name), better: d.betterDirection, unit: d.units[0] }] : [];
  });
  return {
    tests,
    results,
    benchmarks: sportTests.benchmarks,
    positionId: position?.id ?? null,
    positionGroup: position?.group ?? null,
    competitionLevel: profile.competitionLevel,
    sex: profile.benchmarkSex,
    today,
  };
}

export const buildReadiness = (profile: ReadinessProfile, results: Results, sportTests: SportTestsDto, today: string): ReadinessReport =>
  computeReadiness(readinessInput(profile, results, sportTests, today));

/** The score after each counted test day, oldest first. */
export const buildHistory = (profile: ReadinessProfile, results: Results, sportTests: SportTestsDto, today: string): ReadinessPoint[] =>
  readinessHistory(readinessInput(profile, results, sportTests, today));

/** Days after a test when a retest starts to tell you something: 3 weeks. */
export const RETEST_DAYS = 21;

export interface NextMove {
  title: string;
  detail: string;
  to: string;
}

const shortName = (t: TestReadiness) => (t.test.id === "sprint_20m" ? "sprint" : t.test.id === "vertical_jump" ? "jump" : t.test.name);
const logLink = (t: TestReadiness) => (t.test.id === "sprint_20m" ? "/log?open=sprint" : t.test.id === "vertical_jump" ? "/log?open=jump" : "/log");
const by = (method: string) => (method === "plyntiq_camera" ? "camera" : ASSESSMENT_METHODS[method as AssessmentMethod] ?? method.replace(/_/g, " ")).toLowerCase();

/** The one thing to do next, in a few words. The same rules as the engine's `nextStep`, plus when a retest is due. */
export function nextMove(report: ReadinessReport, profile: ReadinessProfile, today: string): NextMove {
  if (report.status === "choose_benchmarks") return { title: "Choose your benchmarks", detail: "Men's or women's, to get a score", to: "/onboarding" };
  if (report.status === "no_benchmarks") {
    const hasPositions = SPORT_POSITIONS.some((p) => p.sportId === profile.primarySportId);
    if (!profile.positionId && hasPositions) return { title: "Add your position", detail: "Your score is measured against it", to: "/onboarding" };
    return { title: "Keep logging your tests", detail: "No benchmark to score them against yet", to: "/log" };
  }
  if (report.status === "needs_tests") {
    const t = report.tests.find((x) => x.status === "needs_tests")!;
    const n = t.testsNeeded;
    return t.sameMethodCount === 0
      ? { title: `Log your first ${shortName(t)} test`, detail: `${MIN_TESTS} measured the same way count toward your score`, to: logLink(t) }
      : { title: `Log ${n} more ${shortName(t)} ${n === 1 ? "test" : "tests"}`, detail: `Measured by ${by(t.method!)}, like before`, to: logLink(t) };
  }
  const scored = report.tests.filter((t) => t.status === "scored");
  // The weakest test; when every benchmark is met, the one tested longest ago.
  const met = scored.every((t) => t.met);
  const t = [...scored].sort((a, b) => (met ? a.currentTo!.localeCompare(b.currentTo!) : a.score! - b.score!))[0]!;
  const due = dayTime(t.currentTo!) + RETEST_DAYS * DAY_MS;
  if (dayTime(today) >= due) return { title: `Retest your ${shortName(t)}`, detail: `Last by ${by(t.method!)}: ${shortDate(t.currentTo!)}`, to: logLink(t) };
  const retest = `Retest from ${shortDate(isoDay(due))}`;
  return met
    ? { title: "Hold your level", detail: `Every benchmark met. ${retest}`, to: "/readiness" }
    : { title: `Work on your ${shortName(t)}`, detail: `${formatValue(t.gap!, t.test.unit === "s" ? 2 : 1)} ${t.test.unit} to go. ${retest}`, to: "/readiness" };
}

/**
 * Home's next step for "No sport, just training", which has no readiness
 * score: from the training log alone.
 */
export function trainingMove(data: TrainingData): NextMove {
  const days = [
    ...data.workouts.map((w) => w.workoutDate),
    ...data.conditioning.map((c) => c.sessionDate),
    ...data.assessments.map((a) => a.assessedOn),
  ].filter((d) => d <= data.today);
  if (days.length === 0) return { title: "Log your first session", detail: "Your graphs fill in as you log", to: "/log" };
  const last = days.reduce((a, b) => (a > b ? a : b));
  const weekAgo = isoDay(dayTime(data.today) - 6 * DAY_MS);
  const thisWeek = new Set(days.filter((d) => d >= weekAgo)).size;
  const week = `${thisWeek} training ${thisWeek === 1 ? "day" : "days"} in the last 7`;
  return last === data.today
    ? { title: "Trained today", detail: week, to: "/history" }
    : { title: "Log today's session", detail: `Last one: ${shortDate(last)}. ${week}`, to: "/log" };
}

/** "20 m sprint" stays as is; "Vertical jump" reads "vertical jump" mid-sentence. */
function lowerFirst(s: string) {
  return /^[A-Z][a-z]/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s;
}

/** "club rugby sevens tryouts", or "club rugby sevens" for an athlete already on a team. */
export function readinessTarget(profile: ReadinessProfile): { line: string; position: string | null } {
  const sport = SPORTS.find((s) => s.id === profile.primarySportId)?.name ?? "your sport";
  const level = profile.competitionLevel && profile.competitionLevel !== "other" ? `${COMPETITION_LEVELS[profile.competitionLevel].toLowerCase()} ` : "";
  const sportName = profile.primarySportId === "other" ? "your sport" : sport.toLowerCase();
  const line = profile.athleteStatus === "tryouts" ? `for ${level}${sportName} tryouts` : `for ${level}${sportName}`;
  const position = profile.positionId ? (POSITIONS_BY_ID[profile.positionId]?.name ?? null) : null;
  return { line, position };
}

/** Whole percent for display; the engine keeps the exact value. */
export const percent = (score: number) => Math.round(score);

export function formatMeasure(value: number, unit: string) {
  return `${round(value, unit === "s" ? 2 : 1)} ${unit}`;
}

export const LEVEL_LABEL = {
  same: "your level",
  any: "any level",
  other: "another level",
} as const;

export const SCOPE_LABEL = {
  position: "your position",
  group: "your position group",
  sport: "the whole sport",
} as const;
