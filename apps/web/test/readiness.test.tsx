import type { AssessmentResultDto, MeDto, PositionBenchmarkDto, SharedViewDto, SportTestsDto } from "@plyntiq/shared";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { sampleSize } from "../src/components/Readiness";
import { localToday } from "../src/lib/format";
import { nextMove, type ReadinessProfile } from "../src/lib/readiness";
import { computeReadiness, type ReadinessInput } from "@plyntiq/analytics";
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

describe("sample size", () => {
  it("reads the player count, and stays silent when the study row has none", () => {
    expect(sampleSize("Outside backs, n = 172. New Zealand")).toBe(172);
    expect(sampleSize("Locks (2019), n = . international")).toBeNull();
    expect(sampleSize(null)).toBeNull();
  });
});

describe("next step", () => {
  const profile = PROFILE_ME.profile as ReadinessProfile;
  const report = (over: Partial<ReadinessInput>) =>
    computeReadiness({
      tests: [
        { id: "sprint_20m", name: "20 m sprint", better: "lower", unit: "s" },
        { id: "vertical_jump", name: "vertical jump", better: "higher", unit: "cm" },
      ],
      results: RESULTS,
      benchmarks: [bench({}), bench({ id: "b2", definitionId: "vertical_jump", valueCanonical: 60 })],
      positionId: "rugby_union.centre",
      positionGroup: "back",
      competitionLevel: "club",
      sex: "male",
      today: localToday(),
      ...over,
    });

  it("asks for a retest once three weeks have passed", () => {
    expect(nextMove(report({}), profile, day(-10)).title).toBe("Work on your jump");
    expect(nextMove(report({}), profile, day(-11))).toMatchObject({ title: "Retest your jump", to: "/log?open=jump" });
  });

  it("covers every benchmark met, no tests, no choice and no benchmark", () => {
    expect(nextMove(report({ benchmarks: [bench({ valueCanonical: 4 })] }), profile, localToday()).title).toBe("Hold your level");
    expect(nextMove(report({ results: [] }), profile, localToday())).toMatchObject({ title: "Log your first sprint test", to: "/log?open=sprint" });
    expect(nextMove(report({ sex: null }), profile, localToday()).title).toBe("Choose your benchmarks");
    expect(nextMove(report({ benchmarks: [] }), profile, localToday()).title).toBe("Keep logging your tests");
    expect(nextMove(report({ benchmarks: [] }), { ...profile, positionId: null }, localToday()).title).toBe("Add your position");
  });
});

describe("selection readiness page", () => {
  it("shows one score against the position's benchmarks, with sources", async () => {
    mockApi(routes([bench({}), bench({ id: "b2", definitionId: "vertical_jump", valueCanonical: 60 })]));
    renderRoute("/readiness");
    // Sprint 3.3 vs 3.0 = 90.9%, jump 52 vs 60 = 86.7%, average 88.8%.
    const score = await screen.findByRole("region", { name: "Your score" });
    expect(within(score).getByRole("img", { name: "89% ready" })).toBeInTheDocument();
    expect(score).toHaveTextContent("Ready for club rugby union tryouts");
    expect(within(score).getByText("Centre")).toBeInTheDocument();
    const gaps = screen.getByRole("region", { name: "Biggest gap: vertical jump" });
    expect(gaps).toHaveTextContent("8.0 cm to go");
    const sprint = within(gaps).getByRole("heading", { name: "20 m sprint" }).closest("li")!;
    expect(sprint).toHaveTextContent("91% of the benchmark");
    expect(within(sprint).getByRole("img", { name: "Typical of last 3: 3.30 s, benchmark 3.00 s" })).toBeInTheDocument();
    expect(within(gaps).getAllByText("Sample study (test data)")[0]!.closest("a")).toHaveAttribute("href", "https://example.org/sample-study");
    // Log a test sits right under the biggest gap.
    expect(within(gaps).getByRole("link", { name: /Log a test/ })).toHaveAttribute("href", "/assessments/new");
    expect(screen.getByRole("heading", { level: 1, name: "Ready" })).toBeInTheDocument();
    // The sum and the trust notes wait behind one tap.
    await userEvent.setup().click(screen.getByText("How the score works and how far to trust it"));
    // The sum is shown with the athlete's own numbers.
    const how = screen.getByRole("region", { name: "How the score works" });
    expect(how).toHaveTextContent("Middle of your last 3");
    expect(how).toHaveTextContent(/3\.00.*3\.30.*91%/);
    // And how many players stand behind each benchmark.
    expect(screen.getByRole("region", { name: "How far to trust it" })).toHaveTextContent("20 players");
    expect(screen.getByText("A rough guide, not a selection cut-off.")).toBeVisible();
  });

  it("keeps a short warning in view when the benchmark is from another level", async () => {
    mockApi(routes([bench({ competitionLevel: "other" })]));
    renderRoute("/readiness");
    expect((await screen.findAllByText("Sprint: other-level players"))[0]).toBeVisible();
    await userEvent.setup().click(screen.getByText("How the score works and how far to trust it"));
    expect(screen.getByText("Not your level")).toBeVisible();
    expect(screen.getByText(/compares you with players at another level/)).toBeInTheDocument();
  });

  it("previews another position without changing the profile", async () => {
    const api = mockApi(
      routes([
        bench({ id: "p1", positionId: "rugby_union.centre", valueCanonical: 3.0 }),
        bench({ id: "p2", positionId: "rugby_union.prop", positionGroup: "forward", valueCanonical: 3.3 }),
        bench({ id: "p3", positionId: "rugby_union.lock", positionGroup: "forward", valueCanonical: 3.2 }),
      ]),
    );
    renderRoute("/readiness");
    const user = userEvent.setup();
    const ladder = await screen.findByRole("region", { name: "Try another position" });
    expect(within(ladder).getByRole("button", { name: /Centre/ })).toHaveAttribute("aria-pressed", "true");
    await user.click(within(ladder).getByRole("button", { name: /Prop/ }));
    const score = screen.getByRole("region", { name: "Your score" });
    expect(within(score).getByRole("img", { name: "100% ready" })).toBeInTheDocument();
    expect(score).toHaveTextContent("Trying Prop");
    await user.click(within(score).getByRole("button", { name: "Back to Centre" }));
    expect(within(score).getByRole("img", { name: "91% ready" })).toBeInTheDocument();
    expect(api.calls.every((c) => c.method === "GET")).toBe(true);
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
    const card = await screen.findByRole("region", { name: "Selection readiness" });
    expect(within(card).getByRole("img", { name: "89% ready" })).toBeInTheDocument();
    expect(within(card).getByRole("link", { name: /See what's behind it/ })).toHaveAttribute("href", "/readiness");
  });

  it("opens Home with the next step", async () => {
    mockApi(routes([bench({}), bench({ id: "b2", definitionId: "vertical_jump", valueCanonical: 60 })]));
    renderRoute("/dashboard");
    const next = await screen.findByRole("link", { name: /^Next step: Work on your jump\. 8\.0 cm to go\. Retest from/ });
    expect(next).toHaveAttribute("href", "/readiness");
    // It comes before the score.
    const card = screen.getByRole("region", { name: "Selection readiness" });
    expect(next.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("goes from the next step straight to logging the missing test", async () => {
    mockApi({ ...routes([bench({})]), "GET /api/assessments": { items: RESULTS.slice(1, 3), nextCursor: null } });
    renderRoute("/dashboard");
    await userEvent.setup().click(await screen.findByRole("link", { name: "Next step: Log 1 more sprint test. Measured by timing gates, like before" }));
    const sheet = await screen.findByRole("dialog", { name: "Sprint" });
    // Starting from the last result.
    expect(within(sheet).getByText("3.20")).toBeInTheDocument();
  });

  it("draws the score over time, and nothing before the first score", async () => {
    const later = { ...result("s4", "sprint_20m", 2, 3.0) };
    mockApi({ ...routes([bench({})]), "GET /api/assessments": { items: [later, ...RESULTS], nextCursor: null } });
    renderRoute("/readiness");
    const graph = await screen.findByRole("region", { name: "Score over time" });
    // Middle of 3.4, 3.3, 3.2 is 91%; of 3.3, 3.2, 3.0 is 94%.
    expect(within(graph).getByRole("img", { name: /^Readiness score: no score before .* 91%, .* 94%$/ })).toBeInTheDocument();
    expect(within(graph).getByText("Not enough")).toBeInTheDocument();
    expect(graph).toHaveTextContent("Up 3 points");
    expect(within(graph).getAllByRole("listitem")).toHaveLength(2);
  });

  it("leaves the graph out until there is a score", async () => {
    mockApi({ ...routes([bench({})]), "GET /api/assessments": { items: RESULTS.slice(1, 3), nextCursor: null } });
    renderRoute("/readiness");
    expect(await screen.findByText("Almost there: a few more tests")).toBeInTheDocument();
    expect(screen.queryByText("Score over time")).not.toBeInTheDocument();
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
