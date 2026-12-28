import type { AssessmentResultDto, MeDto, SportTestsDto } from "@plyntiq/shared";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ticks } from "../src/components/charts";
import { localToday } from "../src/lib/format";
import { EXERCISES, ME, mockApi, type MockRequest } from "./mock-api";
import { renderRoute } from "./render";

afterEach(() => vi.restoreAllMocks());

const PROFILE_ME: MeDto = { ...ME, profile: { ...ME.profile!, preferredWeightUnit: "kg", positionId: "rugby_union.centre", competitionLevel: "club", benchmarkSex: "male" } };
const EMPTY = { items: [], nextCursor: null };
const day = (n: number) => new Date(Date.parse(`${localToday()}T00:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10);
const sprint = (id: string, daysAgo: number, value: number, method: AssessmentResultDto["method"] = "timing_gates"): AssessmentResultDto => ({
  id, definitionId: "sprint_20m", assessedOn: day(daysAgo), value, unit: "s", valueCanonical: value, method,
  surface: null, footwear: null, conditionsNote: null, notes: null, camera: null, createdAt: "", updatedAt: "",
});
const TESTS: SportTestsDto = {
  sportId: "rugby_union", assessments: ["sprint_20m", "vertical_jump"], positions: [],
  benchmarks: [{ id: "b", definitionId: "sprint_20m", positionId: null, positionGroup: "back", competitionLevel: "club", sex: "male", statistic: "mean", valueCanonical: 3, sourceTitle: "Sample study (test data)", sourceUrl: null, sourceDoi: "10.0/x", sampleDescription: null }],
};

function setup(start: AssessmentResultDto[]) {
  let items = start;
  return mockApi({
    "GET /api/me": PROFILE_ME,
    "GET /api/exercises": { exercises: EXERCISES },
    "GET /api/workouts": EMPTY,
    "GET /api/conditioning": EMPTY,
    "GET /api/assessments": () => ({ items, nextCursor: null }),
    "GET /api/catalog/sports/rugby_union/tests": TESTS,
    "POST /api/assessments": ({ body }: MockRequest) => {
      const saved = { ...sprint("new", 0, (body as { value: number }).value), ...(body as object) } as AssessmentResultDto;
      items = [saved, ...items];
      return { result: saved };
    },
    "DELETE /api/assessments/new": () => {
      items = start;
      return null;
    },
    "POST /api/workouts": ({ body }: MockRequest) => ({ workout: { id: "w1", createdAt: "", updatedAt: "", ...(body as object) } }),
  });
}

describe("quick log", () => {
  it("saves a sprint from the last result, shows the score move, and undoes it", async () => {
    const api = setup([sprint("a3", 5, 3.2), sprint("a2", 20, 3.3), sprint("a1", 40, 3.3)]);
    renderRoute("/log");
    const user = userEvent.setup();
    await waitFor(() => expect(api.sent("GET", "/api/assessments")).toHaveLength(1));
    await user.click(await screen.findByRole("button", { name: "Sprint" }));
    const sheet = screen.getByRole("dialog", { name: "Sprint" });
    expect(sheet).toHaveTextContent("3.20s");
    expect(within(sheet).getByRole("radio", { name: "Gates" })).toHaveAttribute("aria-checked", "true");
    await user.click(within(sheet).getByRole("button", { name: "Less, 20 m time" }));
    await user.click(within(sheet).getByRole("button", { name: "Save" }));

    expect(api.sent("POST", "/api/assessments")[0]!.body).toMatchObject({ definitionId: "sprint_20m", value: 3.19, unit: "s", method: "timing_gates", assessedOn: localToday() });
    // Middle of 3.30, 3.30, 3.20 is 3.30 (91%); of 3.30, 3.20, 3.19 it is 3.20 (94%).
    const notice = await screen.findByText(/^Saved\. 91% → 94%/);
    await user.click(within(notice.closest("[role=status]") as HTMLElement).getByRole("button", { name: "Undo" }));
    await waitFor(() => expect(api.sent("DELETE", "/api/assessments/new")).toHaveLength(1));
    await waitFor(() => expect(screen.queryByText(/^Saved/)).not.toBeInTheDocument());
  });

  it("won't save a test until the athlete says how it was measured", async () => {
    const api = setup([sprint("cam", 5, 3.2, "plyntiq_camera")]);
    renderRoute("/log");
    const user = userEvent.setup();
    await waitFor(() => expect(api.sent("GET", "/api/assessments")).toHaveLength(1));
    await user.click(await screen.findByRole("button", { name: "Sprint" }));
    const sheet = screen.getByRole("dialog", { name: "Sprint" });
    await user.click(within(sheet).getByRole("button", { name: "Save" }));
    expect(await within(sheet).findByRole("alert")).toHaveTextContent("Choose how it was measured");
    expect(api.sent("POST", "/api/assessments")).toHaveLength(0);
  });

  it("saves a lift as equal sets in the athlete's unit", async () => {
    const api = setup([]);
    renderRoute("/log");
    const user = userEvent.setup();
    await waitFor(() => expect(api.sent("GET", "/api/conditioning")).toHaveLength(1));
    await user.click(await screen.findByRole("button", { name: "Lift" }));
    const sheet = screen.getByRole("dialog", { name: "Lift" });
    await user.click(within(sheet).getByRole("button", { name: "More, Weight" }));
    await user.click(within(sheet).getByRole("button", { name: "More, Sets" }));
    expect(sheet).toHaveTextContent("Estimated max72.9 kg");
    await user.click(within(sheet).getByRole("button", { name: "Save" }));
    const set = { exerciseId: "back_squat", reps: 5, loadValue: 62.5, loadUnit: "kg" };
    expect(api.sent("POST", "/api/workouts")[0]!.body).toMatchObject({ workoutDate: localToday(), sets: [set, set] });
  });
});

describe("chart ticks", () => {
  it("picks a few round numbers inside the range", () => {
    expect(ticks(3.11, 3.3)).toEqual([3.15, 3.2, 3.25, 3.3]);
    expect(ticks(0, 260)).toEqual([0, 100, 200]);
    expect(ticks(5, 5)).toEqual([]);
  });
});
