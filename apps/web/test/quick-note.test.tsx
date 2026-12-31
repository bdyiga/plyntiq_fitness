import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { readDevice, updateDevice } from "../src/lib/device-store";
import { localToday } from "../src/lib/format";
import { answer, openQuestions, readNote, type NoteContext, type NoteExercise } from "../src/lib/note/read";
import { GYM_LOGS, NOTES } from "./gym-notes";
import { athlete, day, EXERCISES, openApp, workout, world } from "./log-world";

afterEach(() => vi.restoreAllMocks());

const HISTORY = [workout("before", 7, [["back_squat", 4, 5, 97.5], ["romanian_deadlift", 3, 8, 80], ["bench_press", 3, 8, 70], ["barbell_row", 3, 8, 60], ["walking_lunge", 3, 10, 30], ["power_clean", 4, 3, 70], ["push_press", 3, 5, 45]])];
const withHistory: NoteContext = { exercises: EXERCISES, recent: HISTORY, unit: "kg" };
const firstTime: NoteContext = { ...withHistory, recent: [] };

/** The reading in the shorthand of gym-notes.ts. */
function shown(note: string, context: NoteContext) {
  const { exercises, left } = readNote(note, context);
  const sets = (e: NoteExercise) => {
    if (e.order) return `order${[e.order.a, e.order.b, e.order.c].filter((n) => n !== undefined).join("/")}`;
    const groups: { text: string; n: number }[] = [];
    for (const s of e.sets) {
      const text = `${s.reps ?? "?"}@${s.load ?? "?"}`;
      if (groups.at(-1)?.text === text) groups.at(-1)!.n++;
      else groups.push({ text, n: 1 });
    }
    return groups.map((g) => `${e.counted ? g.n : "?"}x${g.text}`).join(" ");
  };
  const doubt = { unit: " kg or lb?", load: " too heavy?" };
  return [
    ...exercises.map((e) => `${e.exercise?.name ?? `[${e.heard}]`} ${sets(e)}${e.unit === "lb" ? " lb" : ""}${e.doubt ? doubt[e.doubt] : ""}`),
    ...left.map((l) => `-${l.why}`),
  ].join(" | ").toLowerCase();
}

describe("reading a note", () => {
  it.each(GYM_LOGS)("reads a real log line: %j", (note, reads) => expect(shown(note, firstTime)).toBe(reads.toLowerCase()));
  it.each(NOTES)("reads %j", (note, reads) => expect(shown(note, withHistory)).toBe(reads.toLowerCase()));

  it("keeps what it can't use: comments go in the workout's note, other lines are listed", () => {
    const read = readNote("did legs today: squat 60x5, 80x5, 100x5x3 rpe 8, leg press 3x12 180kg, 2k row 7:45. felt strong (new shoes)", withHistory);
    expect(read.remarks).toBe("new shoes. did legs today. felt strong");
    expect(read.left).toEqual([{ line: "2k row 7:45", why: "cardio" }]);
    expect(read.exercises[0]!.sets.map((s) => s.rpe)).toEqual([8, 8, 8, 8, 8]);
    expect(readNote("squat 82.5x5 @7, 85x5 @8.5", withHistory).exercises[0]!.sets.map((s) => s.rpe)).toEqual([7, 8.5]);
    expect(readNote("squat 3x5 75%", withHistory).remarks).toBe("75%");
  });

  it("knows the athlete's own exercises, which win over ours", () => {
    const own = [{ id: "own1", name: "Zercher squat", category: "squat" as const, isLowerBody: true, isCustom: true }, { id: "own2", name: "Press", category: "push" as const, isLowerBody: false, isCustom: true }];
    const read = readNote("zercher squats 3x5 60\npress 3x8 40", { ...withHistory, exercises: [...EXERCISES, ...own] });
    expect(read.exercises.map((e) => e.exercise?.id)).toEqual(["own1", "own2"]);
  });

  it("uses the athlete's unit, and doubts a weight that only fits the other one", () => {
    const lb: NoteContext = { exercises: EXERCISES, recent: [workout("a", 3, [["back_squat", 3, 5, 225]], "lb")], unit: "lb" };
    expect(shown("squat 3x5 235", lb)).toBe("back squat 3x5@235 lb");
    expect(shown("squat 3x5 105", lb)).toBe("back squat 3x5@105 lb kg or lb?");
    expect(shown("squat 3x5 105kg", lb)).toBe("back squat 3x5@105");
  });

  it("never comes up with a number, whatever is typed", () => {
    const parts = ["squat", "bench", "rdl", "leg press", "3x5", "100x5x3", "100", "82.5", "kg", "lb", "@", "rpe", "8", "x", "(", ")", "-", "+", "\n", "and", "then", "bw", "bar", "sets", "of", "reps", "felt", "5/3/1", ":", "12:30", "40m", "60s", "%", ";", "*", "?", "<b>", "é", ",", ", "];
    let seed = 7;
    const pick = (n: number) => ((seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff) >> 8) % n;
    for (let i = 0; i < 2500; i++) {
      const note = Array.from({ length: pick(14) }, () => parts[pick(parts.length)]).join(pick(2) ? " " : "");
      const written = new Set([...note.matchAll(/(?=(\d+(?:\.\d+)?))/g)].map((m) => Number(m[1])));
      for (const s of readNote(note, withHistory).exercises.flatMap((e) => e.sets)) {
        const ok = (n: number | null) => n === null || n === 0 || written.has(n);
        if (!ok(s.reps) || !ok(s.load) || s.reps === 0) throw new Error(`${JSON.stringify(note)} read as ${JSON.stringify(s)}`);
      }
    }
  });

  it("stays quick on a full note of anything", () => {
    for (const bit of ["1 ", "x1", "(1", "1-", "a ", "squat 3x5 100, ", "1x1 - a ", "* a", "5,", "rest 1 "]) {
      const start = performance.now();
      readNote(bit.repeat(2000).slice(0, 2000), withHistory);
      expect(performance.now() - start, bit).toBeLessThan(1500);
    }
  });

  it("asks one thing at a time, and the kg or lb answer holds for the whole note", () => {
    let read = readNote("bench 155 3x5\nsquat 225 3x5\nzercher squat 3x5", withHistory);
    expect(openQuestions(read).map((q) => q.asked)).toEqual(["unit", "unit", "exercise"]);
    read = answer(read, 0, { unit: "lb" }, withHistory);
    expect(openQuestions(read)).toEqual([{ at: 2, asked: "exercise" }]);
    read = answer(read, 2, { exercise: EXERCISES.find((e) => e.id === "front_squat")! }, withHistory);
    expect(openQuestions(read)).toEqual([{ at: 2, asked: "load" }]);
    read = answer(read, 2, { load: 300, unit: "kg" }, withHistory);
    expect(openQuestions(read)).toEqual([]);
    expect(answer(read, 0, "leave out", withHistory).exercises).toHaveLength(2);
  });
});

const write = async (app: ReturnType<typeof openApp>, text: string) => {
  const box = await screen.findByLabelText("Your workout");
  await app.user.clear(box);
  await app.user.click(box);
  await app.user.paste(text);
  await app.tap("Read my note");
};
const sent = (w: ReturnType<typeof world>) => w.arrived.at(-1)?.body?.sets.map((s) => `${s.exerciseId} ${s.reps} ${s.loadValue} ${s.loadUnit}`);

describe("logging with a quick note", () => {
  it("goes from the Log screen to a question, the tick list and the account, saving only at the end", async () => {
    const w = world();
    const app = openApp();
    await app.tap(/^Quick note/);
    await write(app, "squat 4x5 100, rdl 3x8 80, lunges bw");
    expect(await screen.findByRole("heading", { name: "How many sets and reps of walking lunge?" })).toHaveFocus();
    expect(screen.getByText("“lunges bw”")).toBeInTheDocument();
    await app.user.type(screen.getByLabelText("Sets"), "3");
    await app.tap("Use");
    expect(screen.getByRole("alert")).toHaveTextContent("Sets go from 1 to 30, and reps from 1 to 100.");
    await app.user.type(screen.getByLabelText("Reps"), "12");
    await app.tap("Use");

    expect(await screen.findByText("Not saved yet. Is this what you did?")).toBeInTheDocument();
    expect(screen.getByText("“squat 4x5 100”")).toBeInTheDocument();
    expect(w.arrived).toHaveLength(0);
    await app.tap("Save 10 sets");
    await waitFor(() => expect(sent(w)).toEqual([...Array(4).fill("back_squat 5 100 kg"), ...Array(3).fill("romanian_deadlift 8 80 kg"), ...Array(3).fill("walking_lunge 12 0 kg")]));
    expect(await screen.findByText("Saved")).toBeInTheDocument();
    expect(readDevice("u1")).toMatchObject({ draft: null, note: "" });
  });

  it("offers last time's weight and reps, but only as an answer", async () => {
    const w = world();
    const app = openApp("/workouts/note");
    await write(app, "bench 3x8\nsquat 3x 100kg");
    await app.tap(/^70 kg same as last time/);
    await app.tap(/^5 reps same as last time/);
    await app.tap("Save 6 sets");
    await waitFor(() => expect(sent(w)).toEqual([...Array(3).fill("bench_press 8 70 kg"), ...Array(3).fill("back_squat 5 100 kg")]));
  });

  it("asks about kg or lb, a weight far from last time, and numbers that read two ways", async () => {
    const w = world();
    const app = openApp("/workouts/note");
    await write(app, "bench 155 3x5\nsquat 1x5 1000\nrdl 15x5");
    expect(await screen.findByText("Last time was 70 kg.")).toBeInTheDocument();
    await app.tap("155 lb");
    expect(await screen.findByRole("heading", { name: "Is 1000 kg right for back squat?" })).toBeInTheDocument();
    await app.user.type(screen.getByLabelText("No, every set was"), "100");
    await app.tap("Use");
    await app.tap("1 set of 5 at 15 kg");
    await app.tap("Save 5 sets");
    await waitFor(() => expect(sent(w)).toEqual([...Array(3).fill("bench_press 5 155 lb"), "back_squat 5 100 kg", "romanian_deadlift 5 15 kg"]));
  });

  it("asks which exercise an unknown name is, and lets a wrong reading be changed on the tick list", async () => {
    const w = world();
    const app = openApp("/workouts/note");
    await write(app, "zercher squat 3x5 60\npress 3x8 50");
    expect(await screen.findByRole("heading", { name: "What's “zercher squat”?" })).toBeInTheDocument();
    expect(screen.getByLabelText("Exercise name")).toHaveValue("Zercher squat");
    await app.tap("Search all exercises");
    await app.user.type(screen.getByLabelText("Search exercises"), "box sq");
    await app.tap("Box squat");
    await app.tap("Overhead press. Wrong exercise?");
    const sheet = await screen.findByRole("dialog", { name: "Which exercise was it?" });
    expect(within(sheet).getByText("“press 3x8 50”")).toBeInTheDocument();
    expect(within(sheet).getByRole("button", { name: "Box squat" })).toBeDisabled();
    await app.tap("Bench press");
    await app.tap("Save 6 sets");
    await waitFor(() => expect(sent(w)).toEqual([...Array(3).fill("box_squat 5 60 kg"), ...Array(3).fill("bench_press 8 50 kg")]));
  });

  it("shows what it left out, puts comments in the note, and logs yesterday's workout on its day", async () => {
    const w = world();
    const app = openApp("/workouts/note");
    await write(app, "yesterday: squat 3x5 100, 2k row 7:45. felt strong\nbench 60 3x8\nbench 70 1x5");
    const left = await screen.findByRole("region", { name: "Not added" });
    expect(left).toHaveTextContent("“2k row 7:45”Quick notes only reads lifting for now.");
    await app.tap("Save 7 sets");
    await waitFor(() => expect(w.arrived).toHaveLength(1));
    expect(w.arrived[0]!.body).toMatchObject({ workoutDate: day(1), notes: "felt strong" });
    // Two bench lines are one exercise.
    expect(sent(w)!.slice(3)).toEqual([...Array(3).fill("bench_press 8 60 kg"), "bench_press 5 70 kg"]);
  });

  it("says so when there is nothing to log, and saves nothing", async () => {
    const w = world();
    const app = openApp("/workouts/note");
    await app.tap("Read my note");
    expect(await screen.findByRole("alert")).toHaveTextContent("Type your workout first");
    await write(app, "team lunch at 12:30");
    expect(await screen.findByText("There's no exercise in this note, so there's nothing to log.")).toBeInTheDocument();
    await app.tap("Change my note");
    await write(app, "bench 3x8");
    await app.tap("Leave this exercise out");
    expect(await screen.findByRole("heading", { name: "No lifts found" })).toBeInTheDocument();
    expect(w.arrived).toHaveLength(0);
    expect(readDevice("u1").draft).toBeNull();
  });

  it("keeps a half-typed note, and takes the tick list back to it", async () => {
    world();
    const before = openApp("/workouts/note");
    await write(before, "squat 3x5 100, bench 3x8");
    before.close();
    const app = openApp();
    await app.tap(/^Quick note.*Carry on: “squat 3x5 100, bench 3x8”/);
    await app.tap("Read my note");
    await app.tap("Body weight");
    await app.tap("Change my quick note");
    expect(await screen.findByLabelText("Your workout")).toHaveValue("squat 3x5 100, bench 3x8");
    expect(readDevice("u1").draft).toBeNull();
  });

  it("asks before it replaces an unfinished workout", async () => {
    world();
    const app = openApp();
    await app.tap(/^Lower body/);
    await app.tap("Back squat, set 1: 5 reps");
    await app.tap("Back to Log");
    await app.tap(/^Quick note/);
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    await write(app, "bench 3x8 70");
    expect(confirm).toHaveBeenCalledWith("Replace your unfinished workout? You ticked 1 of 10 sets.");
    expect(readDevice("u1").draft!.name).toBe("Lower body");
    confirm.mockReturnValue(true);
    await app.tap("Check it");
    expect(await screen.findByRole("heading", { level: 1, name: "Bench press" })).toBeInTheDocument();
  });

  it("works with no signal", async () => {
    const w = world();
    openApp().close();
    const first = openApp();
    await screen.findByRole("button", { name: /^Lower body/ });
    first.close();
    w.signal = false;
    const app = openApp("/workouts/note");
    await write(app, "squat 3x5 100");
    await app.tap("Save 3 sets");
    expect(await screen.findByText("Saved on this phone")).toBeInTheDocument();
    expect(readDevice("u1").waiting).toHaveLength(1);
  });

  it("reads a phone record from before quick notes, and works in lb", async () => {
    localStorage.setItem("plyntiq-athlete:u1", JSON.stringify({ draft: null, waiting: [], offline: {} }));
    const w = world({ me: athlete("u1", "lb"), log: [] });
    const app = openApp("/workouts/note");
    expect(await screen.findByText("Weights are in lb unless you write kg.")).toBeInTheDocument();
    await write(app, "squat 225 3x5");
    await app.tap("Save 3 sets");
    await waitFor(() => expect(sent(w)).toEqual(Array(3).fill("back_squat 5 225 lb")));
    expect(w.arrived[0]!.body!.workoutDate).toBe(localToday());
    updateDevice("u1", () => ({ note: "" }));
  });
});
