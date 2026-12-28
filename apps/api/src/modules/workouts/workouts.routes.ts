import { ATHLETE_HEADER, createWorkoutSchema, updateWorkoutSchema } from "@plyntiq/shared";
import { Hono, type Context } from "hono";
import { requireAuth, requireUserId } from "../../auth/middleware";
import type { AppEnv } from "../../env";
import { apiError, parseJson } from "../../lib/http";
import { parsePageQuery } from "../../lib/pagination";
import { createWorkout, deleteWorkout, getWorkout, listWorkouts, updateWorkout, WorkoutIdTakenError } from "./workout.repository";

const notFound = (c: Context) => apiError(c, 404, "not_found", "Workout not found");

export const workoutRoutes = new Hono<AppEnv>()
  .use(requireAuth)
  .use(async (c, next) => {
    const expected = c.req.header(ATHLETE_HEADER);
    if (expected !== undefined && expected !== requireUserId(c)) {
      return apiError(c, 409, "wrong_account", "This workout was logged in another account");
    }
    await next();
  })
  .get("/", async (c) => {
    return c.json(await listWorkouts(c.var.db, requireUserId(c), parsePageQuery(c)));
  })
  .post("/", async (c) => {
    const input = await parseJson(c, createWorkoutSchema);
    try {
      const { workout, created } = await createWorkout(c.var.db, requireUserId(c), input);
      return c.json({ workout }, created ? 201 : 200);
    } catch (err) {
      if (err instanceof WorkoutIdTakenError) return apiError(c, 409, "conflict", err.message);
      throw err;
    }
  })
  .get("/:id", async (c) => {
    const workout = await getWorkout(c.var.db, requireUserId(c), c.req.param("id"));
    return workout ? c.json({ workout }) : notFound(c);
  })
  .patch("/:id", async (c) => {
    const input = await parseJson(c, updateWorkoutSchema);
    const workout = await updateWorkout(c.var.db, requireUserId(c), c.req.param("id"), input);
    return workout ? c.json({ workout }) : notFound(c);
  })
  .delete("/:id", async (c) => {
    const deleted = await deleteWorkout(c.var.db, requireUserId(c), c.req.param("id"));
    return deleted ? c.body(null, 204) : notFound(c);
  });
