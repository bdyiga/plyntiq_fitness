import {
  createShareLinkSchema,
  shareTokenSchema,
  updateShareLinkSchema,
  type CreatedShareLinkDto,
  type SharedViewDto,
} from "@plyntiq/shared";
import { eq } from "drizzle-orm";
import { Hono, type Context } from "hono";
import { requireAuth, requireUserId } from "../../auth/middleware";
import { users } from "../../db/schema";
import type { AppEnv } from "../../env";
import { apiError, parseJson } from "../../lib/http";
import { networkOf, shareViewsFrom, takeFromLimit } from "../../lib/limits";
import { listAssessments, listCameraProof } from "../assessments/assessment.repository";
import { findProfile } from "../athletes/profile.repository";
import { listConditioning } from "../conditioning/conditioning.repository";
import { listWorkouts } from "../workouts/workout.repository";
import {
  createShareLink,
  deleteShareLink,
  findActiveByToken,
  listShareLinks,
  updateShareLink,
} from "./share.repository";

/** Most recent records a coach link shows. */
export const SHARED_WORKOUTS = 50;
export const SHARED_CONDITIONING = 100;
export const SHARED_ASSESSMENTS = 100;
/** Camera-timed sprints shown with their frames (about 40 KB each). */
export const SHARED_CAMERA_PROOF = 5;

const notFound = (c: Context) => apiError(c, 404, "not_found", "Share link not found");

/** The athlete's own links: list, create, rename or change scopes, turn off. */
export const myShareRoutes = new Hono<AppEnv>()
  .use(requireAuth)
  .get("/", async (c) => c.json({ shares: await listShareLinks(c.var.db, requireUserId(c)) }))
  .post("/", async (c) => {
    const input = await parseJson(c, createShareLinkSchema);
    const { share, token } = await createShareLink(c.var.db, requireUserId(c), input);
    return c.json<CreatedShareLinkDto>({ share, path: `/share/${token}` }, 201);
  })
  .patch("/:id", async (c) => {
    const input = await parseJson(c, updateShareLinkSchema);
    const share = await updateShareLink(c.var.db, requireUserId(c), c.req.param("id"), input);
    return share ? c.json({ share }) : notFound(c);
  })
  .delete("/:id", async (c) => {
    const deleted = await deleteShareLink(c.var.db, requireUserId(c), c.req.param("id"));
    return deleted ? c.body(null, 204) : notFound(c);
  });

/**
 * The read-only page a coach opens. No session: the 256-bit token is the
 * credential. Unknown, malformed, expired and turned-off links all get the
 * same 404, and each network can only open so many a minute. Only the scopes
 * the athlete chose are read, and free-text notes and record IDs are left out.
 */
export const publicShareRoutes = new Hono<AppEnv>().get("/:token", async (c) => {
  c.header("X-Robots-Tag", "noindex, nofollow");
  c.header("Referrer-Policy", "no-referrer");
  const token = shareTokenSchema.safeParse(c.req.param("token"));
  if (!token.success) return notFound(c);
  const network = networkOf(c.req.header("cf-connecting-ip") ?? "unknown");
  if (!(await takeFromLimit(c.var.db, ...shareViewsFrom(network)))) {
    c.header("Retry-After", "60");
    return apiError(c, 429, "too_many_requests", "Too many links opened. Wait a minute and try again.");
  }
  const link = await findActiveByToken(c.var.db, token.data);
  if (!link) return notFound(c);

  const db = c.var.db;
  const { userId, scopes } = link;
  const has = (s: string) => (scopes as string[]).includes(s);
  const first = { after: null };

  const [user, profile, workouts, conditioning, assessments, cameraProof] = await Promise.all([
    db.query.users.findFirst({ where: eq(users.id, userId), columns: { name: true } }),
    has("profile") ? findProfile(db, userId) : null,
    has("workouts") ? listWorkouts(db, userId, { ...first, limit: SHARED_WORKOUTS }) : null,
    has("conditioning") ? listConditioning(db, userId, { ...first, limit: SHARED_CONDITIONING }) : null,
    has("assessments") ? listAssessments(db, userId, { ...first, limit: SHARED_ASSESSMENTS }) : null,
    has("camera_proof") ? listCameraProof(db, userId, SHARED_CAMERA_PROOF) : null,
  ]);
  if (!user) return notFound(c);

  return c.json<SharedViewDto>({
    athleteName: user.name,
    label: link.label,
    scopes: link.scopes,
    expiresAt: link.expiresAt.toISOString(),
    profile: profile
      ? {
          primarySportId: profile.primarySportId,
          primaryGoalId: profile.primaryGoalId,
          positionId: profile.positionId,
          athleteStatus: profile.athleteStatus,
          competitionLevel: profile.competitionLevel,
          benchmarkSex: profile.benchmarkSex,
        }
      : null,
    workouts:
      workouts?.items.map((w) => ({
        workoutDate: w.workoutDate,
        sets: w.sets.map((s) => ({
          exerciseName: s.exerciseName,
          reps: s.reps,
          loadValue: s.loadValue,
          loadUnit: s.loadUnit,
          loadKg: s.loadKg,
          rpe: s.rpe,
        })),
      })) ?? null,
    conditioning:
      conditioning?.items.map((s) => ({
        sessionDate: s.sessionDate,
        type: s.type,
        durationS: s.durationS,
        distanceValue: s.distanceValue,
        distanceUnit: s.distanceUnit,
        sessionRpe: s.sessionRpe,
      })) ?? null,
    assessments:
      assessments?.items.map((a) => ({
        definitionId: a.definitionId,
        assessedOn: a.assessedOn,
        value: a.value,
        unit: a.unit,
        valueCanonical: a.valueCanonical,
        method: a.method,
        surface: a.surface,
        footwear: a.footwear,
        camera: a.camera ? { fps: a.camera.fps, slowMotion: a.camera.slowMotion, precisionS: a.camera.precisionS } : null,
      })) ?? null,
    cameraProof,
  });
});
