import type { MeDto, WorkoutDto } from "@plyntiq/shared";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { localToday } from "../src/lib/format";
import { ME, mockApi } from "./mock-api";
import { renderRoute } from "./render";

afterEach(() => vi.restoreAllMocks());

const day = (n: number) => new Date(Date.parse(`${localToday()}T00:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10);

const TRAINING_ME: MeDto = { ...ME, profile: { ...ME.profile!, primarySportId: "training", primaryGoalId: "max_strength" } };

const workout = (id: string, workoutDate: string): WorkoutDto => ({
  id,
  workoutDate,
  notes: null,
  createdAt: `${workoutDate}T10:00:00Z`,
  updatedAt: `${workoutDate}T10:00:00Z`,
  sets: [{ id: `${id}-1`, exerciseId: "back_squat", exerciseName: "Back squat", setIndex: 0, reps: 5, loadValue: 100, loadUnit: "kg", loadKg: 100, rpe: null }],
});

const routes = (me: MeDto, workouts: WorkoutDto[] = []) => ({
  "GET /api/me": me,
  "GET /api/exercises": { exercises: [] },
  "GET /api/workouts": { items: workouts, nextCursor: null },
  "GET /api/conditioning": { items: [], nextCursor: null },
  "GET /api/assessments": { items: [], nextCursor: null },
  "GET /api/catalog/sports/rugby_union/tests": { sportId: "rugby_union", assessments: ["sprint_20m", "vertical_jump"], positions: [], benchmarks: [] },
});

describe('sign-up with "No sport, just training"', () => {
  it("skips the position, team and benchmark questions, and saves no answers for them", async () => {
    const api = mockApi({ "GET /api/me": { ...ME, profile: null }, "PUT /api/me/profile": (req: { body: unknown }) => ({ profile: req.body }) });
    renderRoute("/onboarding");
    const user = userEvent.setup();
    await user.click(await screen.findByLabelText("Rugby union"));
    expect(screen.getByLabelText("Position (optional)")).toBeInTheDocument();
    expect(screen.getByLabelText("Team level (optional)")).toBeInTheDocument();

    await user.click(screen.getByLabelText("No sport, just training"));
    expect(screen.queryByLabelText("Position (optional)")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Where are you right now? (optional)")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Team level (optional)")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Compare my tests with (optional)")).not.toBeInTheDocument();
    expect(screen.getByText(/like any workout app/)).toBeInTheDocument();

    await user.click(screen.getByLabelText("Build maximal strength"));
    await user.click(screen.getByRole("button", { name: "Continue" }));
    await waitFor(() => expect(api.sent("PUT", "/api/me/profile")).toHaveLength(1));
    expect(api.sent("PUT", "/api/me/profile")[0]!.body).toMatchObject({
      primarySportId: "training",
      positionId: null,
      athleteStatus: null,
      competitionLevel: null,
      benchmarkSex: null,
    });
  });
});

describe("the app with no sport", () => {
  it("puts History where the Ready tab was", async () => {
    mockApi(routes(TRAINING_ME));
    renderRoute("/history");
    const tabs = (await screen.findAllByRole("navigation", { name: "Main" })).at(-1)!;
    expect(within(tabs).getByRole("link", { name: "History" })).toHaveAttribute("href", "/history");
    expect(within(tabs).queryByRole("link", { name: "Ready" })).not.toBeInTheDocument();
    expect(within(screen.getByRole("navigation", { name: "More" })).queryByRole("link", { name: "History" })).not.toBeInTheDocument();
  });

  it("opens Home on the training log, with no readiness card and no benchmark request", async () => {
    const api = mockApi(routes(TRAINING_ME, [workout("w1", day(2))]));
    renderRoute("/dashboard");
    expect(await screen.findByRole("link", { name: /^Next step: Log today's session\. Last one: .*\. 1 training day in the last 7$/ })).toHaveAttribute("href", "/log");
    expect(screen.queryByRole("region", { name: "Selection readiness" })).not.toBeInTheDocument();
    expect(screen.getByText("Your numbers")).toBeInTheDocument();
    expect(api.calls.some((c) => c.url.pathname.startsWith("/api/catalog/sports"))).toBe(false);
  });

  it("starts a new account with a first session to log", async () => {
    mockApi(routes(TRAINING_ME));
    renderRoute("/dashboard");
    expect(await screen.findByRole("link", { name: "Next step: Log your first session. Your graphs fill in as you log" })).toBeInTheDocument();
  });

  it("explains readiness instead of showing an empty score", async () => {
    mockApi(routes(TRAINING_ME));
    renderRoute("/readiness");
    expect(await screen.findByRole("heading", { name: "Readiness needs a sport" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Pick a sport" })).toHaveAttribute("href", "/onboarding");
    expect(screen.queryByText(/% ready/)).not.toBeInTheDocument();
  });
});

describe("rugby athletes", () => {
  it("keep the Ready tab and the readiness card", async () => {
    mockApi(routes(ME));
    renderRoute("/dashboard");
    expect(await screen.findByRole("region", { name: "Selection readiness" })).toBeInTheDocument();
    const tabs = screen.getAllByRole("navigation", { name: "Main" }).at(-1)!;
    expect(within(tabs).getByRole("link", { name: "Ready" })).toBeInTheDocument();
  });
});
