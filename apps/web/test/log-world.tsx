import { ATHLETE_HEADER, EXERCISES as CATALOG, type ExerciseDto, type MeDto, type WorkoutDto } from "@plyntiq/shared";
import { QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { vi } from "vitest";
import { createQueryClient } from "../src/lib/query-client";
import { localToday } from "../src/lib/format";
import { routes } from "../src/router";
import { ME } from "./mock-api";

export const EXERCISES: ExerciseDto[] = CATALOG.map((e) => ({ ...e, isCustom: false }));
export const day = (n: number) => new Date(Date.parse(`${localToday()}T00:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10);

export function workout(id: string, daysAgo: number, lines: [exercise: string, sets: number, reps: number, load: number][], unit: "kg" | "lb" = "kg"): WorkoutDto {
  const sets = lines.flatMap(([exerciseId, n, reps, loadValue]) => Array.from({ length: n }, () => ({ exerciseId, reps, loadValue })));
  return {
    id, workoutDate: day(daysAgo), notes: null, createdAt: "", updatedAt: "",
    sets: sets.map((s, setIndex) => ({ ...s, id: `${id}-${setIndex}`, exerciseName: EXERCISES.find((e) => e.id === s.exerciseId)!.name, setIndex, loadUnit: unit, loadKg: s.loadValue, rpe: null })),
  };
}

/** The history behind the mockups: Monday's lower-body workout, then an upper-body one after it. */
export const LOWER = workout("lower", 7, [["back_squat", 4, 5, 97.5], ["romanian_deadlift", 3, 8, 80], ["walking_lunge", 3, 10, 30]]);
export const UPPER = workout("upper", 3, [["bench_press", 3, 8, 70], ["barbell_row", 3, 8, 60], ["pull_up", 3, 6, 0]]);

type Body = { id: string; workoutDate: string; notes: string | null; sets: { exerciseId: string; reps: number; loadValue: number; loadUnit: "kg" | "lb"; rpe: number | null }[] };

/**
 * A pretend API with one signed-in athlete and a log, plus the network in
 * front of it: `signal` false loses every request, `loseAnswer` lets the next
 * save arrive but not its answer.
 */
export function world({ me = athlete("u1"), log = [UPPER, LOWER] }: { me?: MeDto; log?: WorkoutDto[] } = {}) {
  const w = {
    me: me as MeDto | null,
    log: [...log],
    signal: true,
    loseAnswer: false,
    refuse: null as Response | null,
    /** Workout saves and removals that reached the API, in order. */
    arrived: [] as { method: string; id: string; body: Body | undefined }[],
  };
  const error = (status: number, code: string, message = code) => Response.json({ error: { code, message } }, { status });
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    if (!w.signal) throw new TypeError("Load failed");
    const url = new URL(String(input), "http://localhost");
    const method = init?.method ?? "GET";
    if (url.pathname === "/api/auth/sign-out") {
      w.me = null;
      return Response.json({ success: true });
    }
    if (!w.me) return error(401, "unauthenticated");
    if (url.pathname === "/api/me") return Response.json(w.me);
    if (url.pathname === "/api/exercises") return Response.json({ exercises: EXERCISES });
    if (url.pathname.startsWith("/api/workouts")) {
      const athlete = new Headers(init?.headers).get(ATHLETE_HEADER);
      if (athlete !== null && athlete !== w.me.user.id) return error(409, "wrong_account");
      if (method === "GET") return Response.json({ items: [...w.log].sort((a, b) => b.workoutDate.localeCompare(a.workoutDate)), nextCursor: null });
      if (w.refuse) return w.refuse.clone();
      const body = init?.body ? (JSON.parse(String(init.body)) as Body) : undefined;
      const id = body?.id ?? url.pathname.split("/").at(-1)!;
      w.arrived.push({ method, id, body });
      const saved = w.log.find((x) => x.id === id);
      if (method === "DELETE") {
        if (!saved) return error(404, "not_found");
        w.log = w.log.filter((x) => x !== saved);
        return new Response(null, { status: 204 });
      }
      if (!saved) w.log.push({ ...workout(id, 0, []), workoutDate: body!.workoutDate, notes: body!.notes, sets: body!.sets.map((s, setIndex) => ({ ...s, id: `${id}-${setIndex}`, setIndex, exerciseName: EXERCISES.find((e) => e.id === s.exerciseId)!.name, loadKg: 0 })) });
      if (w.loseAnswer) {
        w.loseAnswer = false;
        throw new TypeError("Load failed");
      }
      return Response.json({ workout: w.log.find((x) => x.id === id) }, { status: saved ? 200 : 201 });
    }
    if (url.pathname === "/api/me/shares") return Response.json({ shares: [] });
    if (["/api/conditioning", "/api/assessments"].includes(url.pathname)) return Response.json({ items: [], nextCursor: null });
    return error(404, "not_found");
  });
  return w;
}

export const athlete = (id: string, unit: "kg" | "lb" = "kg"): MeDto => ({ user: { ...ME.user, id, email: `${id}@example.com` }, profile: { ...ME.profile!, preferredWeightUnit: unit } });

/** Opens the app as a fresh page load would, and counts taps the way the mockups did: one per tap, one per key. */
export function openApp(path = "/log") {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  const view = render(
    <QueryClientProvider client={createQueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  const user = userEvent.setup();
  const count = { taps: 0 };
  return {
    router,
    count,
    close: view.unmount,
    async tap(name: string | RegExp, times = 1) {
      for (let i = 0; i < times; i++) {
        await user.click(await screen.findByRole("button", { name }));
        count.taps++;
      }
    },
    /** Types into whatever has the keyboard. */
    async type(keys: string) {
      await user.keyboard(keys);
      count.taps += keys.length;
    },
    user,
  };
}
