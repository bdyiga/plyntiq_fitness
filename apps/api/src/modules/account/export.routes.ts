import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { requireAuth, requireUserId } from "../../auth/middleware";
import { teamMemberships, users } from "../../db/schema";
import type { AppEnv } from "../../env";
import { findProfile } from "../athletes/profile.repository";
import { ownExercises } from "../exercises/exercise.repository";
import { allShareLinks } from "../sharing/share.repository";

/**
 * Personal data export (JSON), part 1: the account and everything small.
 * Workouts, conditioning and test results come from their paged list
 * endpoints, and the web app joins the parts into one file, so no single
 * request has to serialise years of training (Workers Free allows 10 ms of
 * CPU per request). Credentials and session tokens are never exported.
 */
export const exportRoutes = new Hono<AppEnv>().use(requireAuth).get("/", async (c) => {
  const userId = requireUserId(c);
  const user = await c.var.db.query.users.findFirst({
    where: eq(users.id, userId),
    columns: {
      id: true,
      name: true,
      email: true,
      emailVerified: true,
      adultConfirmed: true,
      privacyPolicyVersion: true,
      createdAt: true,
      updatedAt: true,
    },
  });
  const [profile, customExercises, shareLinks, memberships] =
    await Promise.all([
      findProfile(c.var.db, userId),
      ownExercises(c.var.db, userId),
      allShareLinks(c.var.db, userId),
      c.var.db
        .select({
          teamId: teamMemberships.teamId,
          role: teamMemberships.role,
          status: teamMemberships.status,
          sharedScopes: teamMemberships.sharedScopes,
          joinedAt: teamMemberships.joinedAt,
        })
        .from(teamMemberships)
        .where(eq(teamMemberships.userId, userId)),
    ]);

  c.header("Cache-Control", "no-store");
  return c.json({
    // v2 (M2): training records added. v3: coach share links (no tokens) and team memberships.
    // v4: training records are paged in by the client (see `pagedSections`).
    exportFormatVersion: 4,
    exportedAt: new Date().toISOString(),
    account: user,
    athleteProfile: profile,
    customExercises,
    shareLinks,
    teamMemberships: memberships,
    /** Where to page in the rest: each section's list endpoint, following `nextCursor`. */
    pagedSections: {
      workouts: "/api/workouts",
      conditioning: "/api/conditioning",
      assessmentResults: "/api/assessments",
    },
  });
});
