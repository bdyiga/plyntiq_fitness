import type { ExerciseDto, WorkoutDto } from "@plyntiq/shared";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EXERCISES, ME, mockApi } from "./mock-api";
import { renderRoute } from "./render";

afterEach(() => vi.restoreAllMocks());

const LAST_WORKOUT: WorkoutDto = {
  id: "w-last",
  workoutDate: "2026-10-20",
  notes: null,
  createdAt: "2026-10-20T10:00:00Z",
  updatedAt: "2026-10-20T10:00:00Z",
  sets: [
    { id: "s1", exerciseId: "back_squat", exerciseName: "Back squat", setIndex: 0, reps: 5, loadValue: 225, loadUnit: "lb", loadKg: 102.06, rpe: 8 },
    { id: "s2", exerciseId: "deadlift", exerciseName: "Deadlift", setIndex: 1, reps: 3, loadValue: 140, loadUnit: "kg", loadKg: 140, rpe: null },
  ],
};

const routes = (more: Record<string, unknown> = {}) => ({
  "GET /api/me": ME,
  "GET /api/exercises": { exercises: EXERCISES },
  "GET /api/workouts": { items: [LAST_WORKOUT], nextCursor: null },
  "GET /api/workouts/w-last": { workout: LAST_WORKOUT },
  "PATCH /api/workouts/w-last": ({ body }: { body: unknown }) => ({ workout: { ...LAST_WORKOUT, ...(body as object) } }),
  ...more,
});

async function open(more?: Record<string, unknown>) {
  const api = mockApi(routes(more));
  renderRoute("/workouts/w-last/edit");
  await screen.findByRole("heading", { name: "Edit workout" });
  return { api, user: userEvent.setup() };
}

describe("editing a saved workout", () => {
  it("adds, copies and removes sets, and saves with PATCH", async () => {
    const { api, user } = await open();
    const load = screen.getByLabelText("Set 1 Load");
    await user.clear(load);
    await user.type(load, "235");
    // The next set of the same exercise is one tap, a copy of the last.
    await user.click(screen.getByRole("button", { name: "Add set" }));
    expect(within(screen.getByRole("listitem", { name: "Set 3: Back squat" })).getByLabelText("Set 3 Load")).toHaveValue("235");
    await user.click(screen.getByRole("button", { name: "Remove set 2" }));
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => expect(api.sent("PATCH", "/api/workouts/w-last")).toHaveLength(1));
    expect(api.sent("PATCH", "/api/workouts/w-last")[0]!.body).toMatchObject({
      workoutDate: "2026-10-20",
      sets: [
        { exerciseId: "back_squat", loadValue: 235, loadUnit: "lb", rpe: 8 },
        { exerciseId: "back_squat", loadValue: 235, loadUnit: "lb", rpe: 8 },
      ],
    });
  });

  it("shows validation errors without calling the API", async () => {
    const { api, user } = await open();
    await user.clear(screen.getByLabelText("Set 1 Load"));
    await user.type(screen.getByLabelText("Set 2 RPE"), "12");
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    expect(await screen.findByText(/Enter a load \(0 for bodyweight\)/)).toBeInTheDocument();
    expect(screen.getByText(/RPE must be 1–10/)).toBeInTheDocument();
    expect(api.sent("PATCH", "/api/workouts/w-last")).toHaveLength(0);
  });

  it("shows server-side errors next to the fields", async () => {
    const issues = [{ path: "sets.0.exerciseId", message: "Unknown exercise" }];
    const { user } = await open({
      "PATCH /api/workouts/w-last": Response.json({ error: { code: "validation_failed", message: "Request validation failed", issues } }, { status: 400 }),
    });
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    expect(await screen.findByText("Unknown exercise")).toBeInTheDocument();
  });

  it("adds a custom exercise and selects it", async () => {
    const custom: ExerciseDto = { id: "c1", name: "Landmine press", category: "push", isLowerBody: false, isCustom: true };
    let exercises = EXERCISES;
    const api = mockApi({
      ...routes(),
      "GET /api/exercises": () => ({ exercises }),
      "POST /api/exercises": () => {
        exercises = [...EXERCISES, custom];
        return { exercise: custom };
      },
    });
    renderRoute("/workouts/w-last/edit");
    const user = userEvent.setup();

    await user.click(await screen.findByText("Can't find it? Add your own exercise"));
    await user.type(screen.getByLabelText("Exercise name"), "Landmine press");
    await user.selectOptions(screen.getByLabelText("Movement"), "push");
    await user.click(screen.getByRole("button", { name: "Add exercise" }));

    await waitFor(() => expect(screen.getByLabelText("Exercise")).toHaveValue("c1"));
    expect(api.sent("POST", "/api/exercises")[0]!.body).toEqual({ name: "Landmine press", category: "push", isLowerBody: false });
  });
});
