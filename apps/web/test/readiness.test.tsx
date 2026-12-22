import type { AssessmentResultDto, MeDto, PositionBenchmarkDto, SharedViewDto, SportTestsDto } from "@plyntiq/shared";
import { screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { localToday } from "../src/lib/format";
import { ME, mockApi } from "./mock-api";
import { renderRoute } from "./render";

afterEach(() => vi.restoreAllMocks());

const day = (n: number) => {
  const d = new Date(Date.parse(`${localToday()}T00:00:00Z`) - n * 86_400_000);
  return d.toISOString().slice(0, 10);
};

const result = (id: string, definitionId: "sprint_20m" | "vertical_jump", daysAgo: number, value: number): AssessmentResultDto => ({
  id,
  definitionId,
  assessedOn: day(daysAgo),
  value,
  unit: definitionId === "sprint_20m" ? "s" : "cm",
  valueCanonical: value,
  method: definitionId === "sprint_20m" ? "timing_gates" : "jump_mat",
  surface: null,
  footwear: null,
  conditionsNote: null,
  notes: null,
  camera: null,
  createdAt: "",
  updatedAt: "",
});

// Sample benchmarks for tests only, not real data.
const bench = (over: Partial<PositionBenchmarkDto>): PositionBenchmarkDto => ({
  id: "b1",
  definitionId: "sprint_20m",
  positionId: null,
  positionGroup: "back",
  competitionLevel: "club",
  sex: "male",
  statistic: "mean",
  valueCanonical: 3.0,
  sourceTitle: "Sample study (test data)",
  sourceUrl: "https://example.org/sample-study",
  sourceDoi: null,
  sampleDescription: "Club backs, n = 20 (test data)",
  ...over,
});

const tests = (benchmarks: PositionBenchmarkDto[]): SportTestsDto => ({
  sportId: "rugby_union",
  assessments: ["sprint_20m", "vertical_jump"],
  positions: [{ id: "rugby_union.centre", name: "Centre", group: "back" }],
  benchmarks,
});

const PROFILE_ME: MeDto = {
  ...ME,
  profile: { ...ME.profile!, positionId: "rugby_union.centre", athleteStatus: "tryouts", competitionLevel: "club", benchmarkSex: "male" },
};

const RESULTS = [
  result("s1", "sprint_20m", 40, 3.4),
  result("s2", "sprint_20m", 25, 3.3),
  result("s3", "sprint_20m", 10, 3.2),
  result("j1", "vertical_jump", 40, 50),
  result("j2", "vertical_jump", 25, 52),
  result("j3", "vertical_jump", 10, 54),
];

const routes = (benchmarks: PositionBenchmarkDto[], me: MeDto = PROFILE_ME) => ({
  "GET /api/me": me,
  "GET /api/exercises": { exercises: [] },
  "GET /api/workouts": { items: [], nextCursor: null },
  "GET /api/conditioning": { items: [], nextCursor: null },
  "GET /api/assessments": { items: RESULTS, nextCursor: null },
  "GET /api/catalog/sports/rugby_union/tests": tests(benchmarks),
});

describe("selection readiness page", () => {
  it("shows one score against the position's benchmarks, with sources", async () => {
    mockApi(routes([bench({}), bench({ id: "b2", definitionId: "vertical_jump", valueCanonical: 60 })]));
    renderRoute("/readiness");
    // Sprint 3.3 vs 3.0 = 90.9%, jump 52 vs 60 = 86.7%, average 88.8%.
    expect(await screen.findByText(/ready for club rugby union tryouts/)).toHaveTextContent("89% ready for club rugby union tryouts");
    expect(screen.getByText("Position: Centre")).toBeInTheDocument();
    const sprint = screen.getByRole("heading", { name: "20 m sprint" }).closest("li")!;
    expect(within(sprint).getByText("91% of the benchmark")).toBeInTheDocument();
    expect(within(sprint).getByRole("link", { name: "Sample study (test data)" })).toHaveAttribute("href", "https://example.org/sample-study");
    expect(screen.getByText(/Your biggest gap is the vertical jump: 8 cm/)).toBeInTheDocument();
  });

  it("says clearly when there's no benchmark, and shows no score", async () => {
    mockApi(routes([]));
    renderRoute("/readiness");
    expect(await screen.findByText("No benchmark for your position yet")).toBeInTheDocument();
    expect(screen.queryByText(/% ready/)).not.toBeInTheDocument();
    expect(screen.getAllByText("No benchmark")).toHaveLength(2);
  });

  it("asks the athlete to choose men's or women's benchmarks", async () => {
    mockApi(routes([bench({})], { ...PROFILE_ME, profile: { ...PROFILE_ME.profile!, benchmarkSex: null } }));
    renderRoute("/readiness");
    expect(await screen.findByText("Choose your benchmarks to get a score")).toBeInTheDocument();
    expect(screen.queryByText(/% ready/)).not.toBeInTheDocument();
  });

  it("waits for three tests measured the same way", async () => {
    mockApi({ ...routes([bench({})]), "GET /api/assessments": { items: RESULTS.slice(1, 3), nextCursor: null } });
    renderRoute("/readiness");
    expect(await screen.findByText("Almost there: a few more tests")).toBeInTheDocument();
    expect(screen.getAllByText(/Log 1 more 20 m sprint test measured by timing gates/).length).toBeGreaterThan(0);
  });

  it("puts the card on the dashboard", async () => {
    mockApi(routes([bench({}), bench({ id: "b2", definitionId: "vertical_jump", valueCanonical: 60 })]));
    renderRoute("/dashboard");
    expect(await screen.findByText(/89%/, { selector: "span" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /See the breakdown/ })).toHaveAttribute("href", "/readiness");
  });
});

describe("readiness on the coach link", () => {
  const TOKEN = "b".repeat(43);
  const view = (scopes: SharedViewDto["scopes"]): SharedViewDto => ({
    athleteName: "Alex",
    label: "Coach Ruiz",
    scopes,
    expiresAt: "2027-06-19T10:00:00Z",
    profile: scopes.includes("profile")
      ? { primarySportId: "rugby_union", primaryGoalId: "acceleration", positionId: "rugby_union.centre", athleteStatus: "on_team", competitionLevel: "club", benchmarkSex: "male" }
      : null,
    workouts: null,
    conditioning: null,
    cameraProof: null,
    assessments: RESULTS.map(({ definitionId, assessedOn, value, unit, valueCanonical, method }) => ({ definitionId, assessedOn, value, unit, valueCanonical, method, surface: null, footwear: null, camera: null })),
  });

  it("shows when the athlete shares their profile and results", async () => {
    mockApi({ [`GET /api/share/${TOKEN}`]: view(["profile", "assessments"]), "GET /api/catalog/sports/rugby_union/tests": tests([bench({})]) });
    renderRoute(`/share/${TOKEN}`);
    expect(await screen.findByRole("heading", { name: "Selection readiness" })).toBeInTheDocument();
    expect(screen.getByText("91% ready")).toBeInTheDocument();
  });

  it("stays hidden without the profile", async () => {
    mockApi({ [`GET /api/share/${TOKEN}`]: view(["assessments"]), "GET /api/catalog/sports/rugby_union/tests": tests([bench({})]) });
    renderRoute(`/share/${TOKEN}`);
    expect(await screen.findByRole("heading", { name: "Alex" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Selection readiness" })).not.toBeInTheDocument();
  });
});
