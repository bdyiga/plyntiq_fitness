import { computeReadiness, round, type ReadinessReport } from "@plyntiq/analytics";
import {
  ASSESSMENT_DEFINITIONS,
  COMPETITION_LEVELS,
  POSITIONS_BY_ID,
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

/** The profile fields readiness reads; the coach view's shared profile has the same shape. */
export interface ReadinessProfile {
  primarySportId: SportId;
  positionId: SportPositionId | null;
  athleteStatus: AthleteStatus | null;
  competitionLevel: CompetitionLevel | null;
  benchmarkSex: BenchmarkSex | null;
}

/** The sport's test set, positions and reviewed benchmarks. The catalog route is public, so coach links can use it. */
export function useSportTests(sportId: string | undefined) {
  return useQuery({
    queryKey: queryKeys.sportTests(sportId ?? ""),
    queryFn: () => api.sportTests(sportId!),
    enabled: !!sportId,
    staleTime: 60 * 60_000,
  });
}

export function buildReadiness(
  profile: ReadinessProfile,
  results: readonly { definitionId: string; assessedOn: string; valueCanonical: number; method: AssessmentMethod }[],
  sportTests: SportTestsDto,
  today: string,
): ReadinessReport {
  const position = profile.positionId ? POSITIONS_BY_ID[profile.positionId] : undefined;
  const tests = sportTests.assessments.flatMap((id) => {
    const d = ASSESSMENT_DEFINITIONS.find((x) => x.id === id);
    return d ? [{ id: d.id, name: lowerFirst(d.name), better: d.betterDirection, unit: d.units[0] }] : [];
  });
  return computeReadiness({
    tests,
    results,
    benchmarks: sportTests.benchmarks,
    positionId: position?.id ?? null,
    positionGroup: position?.group ?? null,
    competitionLevel: profile.competitionLevel,
    sex: profile.benchmarkSex,
    today,
  });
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
