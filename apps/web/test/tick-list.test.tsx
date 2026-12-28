import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { localToday } from "../src/lib/format";
import { dayName, draftFrom, inUnit, parseLoad, sessionName, tick } from "../src/lib/workout-draft";
import { athlete, day, EXERCISES, LOWER, openApp, workout, world } from "./log-world";

afterEach(() => vi.restoreAllMocks());

/** Squat 4 × 5 at 100 (up from 97.5), Romanian deadlift 3 × 8 at 80, lunge 10, 10, 8 at 30. */
const SESSION = [
  ...[5, 5, 5, 5].map((reps) => ["back_squat", reps, 100]),
  ...[8, 8, 8].map((reps) => ["romanian_deadlift", reps, 80]),
  ...[10, 10, 8].map((reps) => ["walking_lunge", reps, 30]),
];
const sent = (w: ReturnType<typeof world>) => w.arrived.at(-1)?.body?.sets.map((s) => [s.exerciseId, s.reps, s.loadValue]);

type App = ReturnType<typeof openApp>;
const tickEach = async (app: App) => {
  for (const [name, sets, reps] of [["Back squat", 4, 5], ["Romanian deadlift", 3, 8], ["Walking lunge", 3, 10]] as const)
    for (let i = 1; i <= sets; i++) await app.tap(`${name}, set ${i}: ${reps} reps`);
};
const lastLungeWas8 = async (app: App) => {
  await app.tap("Walking lunge, set 3: 10 reps, done");
  await app.tap("Less, Reps", 2);
  await app.tap("Done");
};

describe("tap counts for the same 10-set workout, from the Log screen to saved", () => {
  it("takes 17 ticking each set while training", async () => {
    const w = world();
    const app = openApp();
    await app.tap(/^Lower body/);
    await app.tap("More weight, Back squat");
    await tickEach(app);
    await lastLungeWas8(app);
    await app.tap("Finish with 10 sets");
    await waitFor(() => expect(sent(w)).toEqual(SESSION));
    expect(app.count.taps).toBe(17);
    expect(await screen.findByText("Saved")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Your workout" })).toHaveTextContent("Back squat4 × 5 at 100 kgRomanian deadlift3 × 8 at 80 kgWalking lunge10, 10, 8 at 30 kg");
  });

  it("takes 10 with Tick all, logged afterwards", async () => {
    const w = world();
    const app = openApp();
    await app.tap(/^Lower body/);
    await app.tap("More weight, Back squat");
    for (const name of ["Back squat", "Romanian deadlift", "Walking lunge"]) await app.tap(`Tick all, ${name}`);
    await lastLungeWas8(app);
    await app.tap("Finish with 10 sets");
    await waitFor(() => expect(sent(w)).toEqual(SESSION));
    expect(app.count.taps).toBe(10);
  });

  it("takes 36 for a first ever workout, with nothing to copy", async () => {
    const w = world({ log: [] });
    const app = openApp();
    await app.tap("New workout");
    for (const name of ["Back squat", "Romanian deadlift", "Walking lunge"]) await app.tap(name);
    await app.tap("Done");
    await app.tap(/^Change Back squat/);
    await app.type("100");
    await app.tap("More, Sets");
    await app.tap("Done");
    await app.tap(/^Change Romanian deadlift/);
    await app.type("80");
    await app.tap("Reps 8");
    await app.tap("Done");
    await app.tap(/^Change Walking lunge/);
    await app.type("30");
    await app.tap("Reps 10");
    await app.tap("Done");
    await tickEach(app);
    await lastLungeWas8(app);
    await app.tap("Finish with 10 sets");
    await waitFor(() => expect(sent(w)).toEqual(SESSION));
    expect(app.count.taps).toBe(36);
  });
});

describe("ticking a workout off", () => {
  it("keeps every tap through a reload and offers to carry on", async () => {
    world();
    const before = openApp();
    await before.tap(/^Lower body/);
    await before.tap("Back squat, set 1: 5 reps");
    await before.tap("More weight, Back squat");
    before.close();

    const again = openApp("/workouts/new");
    expect(await screen.findByText("1 of 10")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Back squat, set 1: 5 reps at 97.5 kg, done" })).toBeInTheDocument();
    await again.tap("Back to Log");
    expect(await screen.findByText("Lower body, unfinished")).toBeInTheDocument();

    // Another start asks first, and No keeps the ticks.
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    await again.tap(/^Upper body/);
    expect(confirm).toHaveBeenCalledOnce();
    await again.tap("Carry on");
    expect(await screen.findByText("1 of 10")).toBeInTheDocument();
  });

  it("changes the weight only of the sets still to do, or of one set on its own", async () => {
    const w = world();
    const app = openApp();
    await app.tap(/^Lower body/);
    await app.tap("Back squat, set 1: 5 reps");
    await app.tap("More weight, Back squat");
    await app.tap("Tick all, Back squat");
    await app.tap("Back squat, set 4: 5 reps, done");
    await app.tap("More, Weight, this set only");
    await app.tap("RPE 8.5");
    await app.tap("Done");
    await app.tap("Finish with 4 sets");
    expect(await screen.findByText("6 sets aren't ticked and won't be saved.")).toBeInTheDocument();
    await app.tap("Save 4 sets");
    await waitFor(() => expect(w.arrived).toHaveLength(1));
    expect(w.arrived[0]!.body!.sets.map((s) => [s.loadValue, s.rpe])).toEqual([[97.5, null], [100, null], [100, null], [102.5, 8.5]]);
    expect(w.arrived[0]!.body!.workoutDate).toBe(localToday());
  });

  it("adds and removes sets and exercises, with a note and another day", async () => {
    const w = world();
    const app = openApp();
    await app.tap(/^Lower body/);
    await app.tap("Add a set, Back squat");
    await app.tap("Tick all, Back squat");
    await app.tap("Back squat, set 5: 5 reps, done");
    await app.tap("Not done yet");
    await app.tap(/^Change Romanian deadlift/);
    await app.tap("Remove exercise");
    await app.tap(/^Change Walking lunge/);
    await app.tap("Remove exercise");
    // A new exercise starts as it was last done.
    await app.tap("Add exercise");
    await app.user.type(screen.getByLabelText("Search exercises"), "pull");
    await app.tap("Pull-up");
    await app.tap("Done");
    await app.tap("Tick all, Pull-up");
    await app.user.click(screen.getByText("Note or another day"));
    await app.user.type(screen.getByLabelText("Note (optional)"), "Felt strong");
    fireEvent.change(screen.getByLabelText("Day"), { target: { value: day(1) } });
    await app.tap("Finish with 7 sets");
    await app.tap("Save 7 sets");
    await waitFor(() => expect(w.arrived).toHaveLength(1));
    const { body } = w.arrived[0]!;
    expect(body).toMatchObject({ workoutDate: day(1), notes: "Felt strong" });
    expect(body!.sets.map((s) => `${s.exerciseId} ${s.reps} ${s.loadValue}`)).toEqual([...Array(4).fill("back_squat 5 97.5"), ...Array(3).fill("pull_up 6 0")]);
  });

  it("asks for a weight before it ticks an exercise that has none, and won't finish with nothing ticked", async () => {
    world({ log: [] });
    const app = openApp("/workouts/new");
    await app.tap("Back squat");
    await app.tap("Done");
    await app.tap("Tick all, Back squat");
    const box = await screen.findByLabelText("Weight (0 for body weight)");
    expect(box).toHaveFocus();
    await app.type("abc");
    expect(screen.getByRole("alert")).toHaveTextContent("Use a number up to 2000");
    await app.tap("Done");
    expect(screen.queryByRole("button", { pressed: true })).not.toBeInTheDocument();
    await app.tap("Finish");
    expect(await screen.findByRole("alert")).toHaveTextContent("Tick at least one set first");
  });

  it("works in lb, and keeps the unit an earlier workout was logged in", async () => {
    const w = world({ me: athlete("u1", "lb"), log: [workout("a", 2, [["back_squat", 2, 5, 225]], "lb"), workout("b", 5, [["deadlift", 1, 3, 140]], "kg")] });
    const app = openApp();
    await app.tap(/^Back squat/);
    await app.tap("More weight, Back squat");
    await app.tap("Add exercise");
    await app.tap("Deadlift");
    await app.tap("Bench press");
    await app.tap("Done");
    await app.tap(/^Change Bench press/);
    expect(within(screen.getByRole("dialog")).getByRole("radio", { name: "lb" })).toHaveAttribute("aria-checked", "true");
    await app.type("185");
    await app.tap("Done");
    for (const name of ["Back squat", "Deadlift", "Bench press"]) await app.tap(`Tick all, ${name}`);
    await app.tap(/^Finish with/);
    await waitFor(() => expect(w.arrived).toHaveLength(1));
    const lines = new Set(w.arrived[0]!.body!.sets.map((s) => `${s.exerciseId} ${s.loadValue} ${s.loadUnit}`));
    expect([...lines]).toEqual(["back_squat 230 lb", "deadlift 140 kg", "bench_press 185 lb"]);
  });
});

describe("workout drafts", () => {
  it("names a workout from its exercises", () => {
    expect(sessionName(LOWER, EXERCISES)).toBe("Lower body");
    expect(sessionName(workout("x", 1, [["bench_press", 1, 5, 80], ["back_squat", 1, 5, 80]]), EXERCISES)).toBe("Full body");
    expect(sessionName(workout("x", 1, [["bench_press", 1, 5, 80]]), EXERCISES)).toBe("Bench press");
  });

  it("puts sets of one exercise together, starts them unticked and drops last time's RPE", () => {
    const mixed = workout("x", 1, [["bench_press", 1, 8, 60], ["pull_up", 1, 6, 0], ["bench_press", 1, 5, 80]]);
    mixed.sets[0]!.rpe = 9;
    const d = draftFrom(mixed, "Upper body");
    expect(d.exercises.map((e) => [e.name, e.sets.map((s) => [s.reps, s.load, s.rpe, s.done])])).toEqual([
      ["Bench press", [[8, 60, null, false], [5, 80, null, false]]],
      ["Pull-up", [[6, 0, null, false]]],
    ]);
    expect(tick(d, 0, 1).tickedOn).toBe(localToday());
  });

  it("reads typed weights and converts between kg and lb", () => {
    expect(["82.5", "82,5", "", "0", "-5", "1e3", "2001", "x"].map(parseLoad)).toEqual([82.5, 82.5, null, 0, undefined, undefined, undefined, undefined]);
    const set = { reps: 5, load: 100, unit: "kg" as const, rpe: null, done: false };
    expect(inUnit(set, "lb")).toEqual({ unit: "lb", load: 220.5 });
    expect(inUnit(set, "kg")).toEqual({});
  });

  it("says when a workout was", () => {
    expect([dayName("2026-12-28", "2026-12-28"), dayName("2026-12-27", "2026-12-28"), dayName("2026-12-24", "2026-12-28")]).toEqual(["Today", "Yesterday", "Thursday"]);
  });
});
