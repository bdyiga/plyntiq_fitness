import type { SportTestsDto } from "@plyntiq/shared";
import { and, asc, eq, isNotNull } from "drizzle-orm";
import { Hono } from "hono";
import { athleticGoals, positionBenchmarks, sportAssessments, sportPositions, sports } from "../../db/schema";
import type { AppEnv } from "../../env";
import { apiError } from "../../lib/http";

export const catalogRoutes = new Hono<AppEnv>()
  .get("/sports", async (c) => {
    const rows = await c.var.db
      .select({ id: sports.id, name: sports.name })
      .from(sports)
      .where(eq(sports.isActive, true))
      .orderBy(asc(sports.name));
    c.header("Cache-Control", "public, max-age=3600");
    return c.json({ sports: rows });
  })
  .get("/goals", async (c) => {
    const rows = await c.var.db
      .select({ id: athleticGoals.id, name: athleticGoals.name, quality: athleticGoals.quality })
      .from(athleticGoals)
      .where(eq(athleticGoals.isActive, true))
      .orderBy(asc(athleticGoals.name));
    c.header("Cache-Control", "public, max-age=3600");
    return c.json({ goals: rows });
  })
  /** A sport's test set, positions and reviewed benchmarks (sport-specific data is rows, not code). */
  .get("/sports/:sportId/tests", async (c) => {
    const db = c.var.db;
    const sportId = c.req.param("sportId");
    const sport = await db.query.sports.findFirst({ where: and(eq(sports.id, sportId), eq(sports.isActive, true)) });
    if (!sport) return apiError(c, 404, "not_found", "Sport not found");

    const [tests, positions, benchmarks] = await Promise.all([
      db
        .select({ definitionId: sportAssessments.definitionId })
        .from(sportAssessments)
        .where(eq(sportAssessments.sportId, sportId))
        .orderBy(asc(sportAssessments.sortOrder)),
      db
        .select({ id: sportPositions.id, name: sportPositions.name, group: sportPositions.positionGroup })
        .from(sportPositions)
        .where(and(eq(sportPositions.sportId, sportId), eq(sportPositions.isActive, true)))
        .orderBy(asc(sportPositions.sortOrder)),
      db
        .select()
        .from(positionBenchmarks)
        .where(and(eq(positionBenchmarks.sportId, sportId), isNotNull(positionBenchmarks.reviewedAt))),
    ]);
    c.header("Cache-Control", "public, max-age=3600");
    return c.json<SportTestsDto>({
      sportId: sport.id as SportTestsDto["sportId"],
      assessments: tests.map((t) => t.definitionId as SportTestsDto["assessments"][number]),
      positions: positions as SportTestsDto["positions"],
      benchmarks: benchmarks.map((b) => ({
        id: b.id,
        definitionId: b.definitionId as SportTestsDto["benchmarks"][number]["definitionId"],
        positionId: b.positionId as SportTestsDto["benchmarks"][number]["positionId"],
        positionGroup: b.positionGroup,
        competitionLevel: b.competitionLevel as SportTestsDto["benchmarks"][number]["competitionLevel"],
        sex: b.sex as SportTestsDto["benchmarks"][number]["sex"],
        statistic: b.statistic,
        valueCanonical: b.valueCanonical,
        sourceTitle: b.sourceTitle,
        sourceUrl: b.sourceUrl,
        sourceDoi: b.sourceDoi,
        sampleDescription: b.sampleDescription,
      })),
    });
  });
