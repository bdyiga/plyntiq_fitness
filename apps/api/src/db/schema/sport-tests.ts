import { sql } from "drizzle-orm";
import { check, index, integer, primaryKey, real, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { assessmentDefinitions } from "./assessments";
import { sports } from "./athletes";

/**
 * Sport-specific data lives in rows, not code (Dec 21 decision): rugby is one
 * set of positions, tests and benchmarks; football later is new seed rows.
 * Seeds must match SPORT_POSITIONS and SPORT_ASSESSMENTS in the shared catalog
 * (enforced by test).
 */
export const sportPositions = sqliteTable(
  "sport_positions",
  {
    id: text("id").primaryKey(),
    sportId: text("sport_id")
      .notNull()
      .references(() => sports.id),
    name: text("name").notNull(),
    /** Coarse group (e.g. forward | back) for benchmarks when a position has little data. */
    positionGroup: text("position_group").notNull(),
    sortOrder: integer("sort_order").notNull(),
    isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
  },
  (t) => [index("sport_positions_sport_idx").on(t.sportId, t.sortOrder)],
);

/** Which sport-independent assessment definitions make up a sport's test set. */
export const sportAssessments = sqliteTable(
  "sport_assessments",
  {
    sportId: text("sport_id")
      .notNull()
      .references(() => sports.id),
    definitionId: text("definition_id")
      .notNull()
      .references(() => assessmentDefinitions.id),
    sortOrder: integer("sort_order").notNull(),
  },
  (t) => [primaryKey({ columns: [t.sportId, t.definitionId] })],
);

/**
 * Reference values for comparing an athlete with their position and level.
 * Deliberately not seeded: every row needs a real, reviewed source, and no
 * numbers are invented. Only rows with `reviewed_at` set are served.
 */
export const positionBenchmarks = sqliteTable(
  "position_benchmarks",
  {
    id: text("id").primaryKey(),
    sportId: text("sport_id")
      .notNull()
      .references(() => sports.id),
    definitionId: text("definition_id")
      .notNull()
      .references(() => assessmentDefinitions.id),
    /** Null = the whole sport (or the whole group, when position_group is set). */
    positionId: text("position_id").references(() => sportPositions.id),
    positionGroup: text("position_group"),
    /** Null = any level. */
    competitionLevel: text("competition_level"),
    /** male | female; null when the study doesn't say (kept for reference, never scored). */
    sex: text("sex"),
    /** e.g. mean | median | p75 | p90, in the definition's canonical unit. */
    statistic: text("statistic").notNull(),
    valueCanonical: real("value_canonical").notNull(),
    sourceTitle: text("source_title").notNull(),
    sourceUrl: text("source_url"),
    sourceDoi: text("source_doi"),
    sampleDescription: text("sample_description"),
    reviewedAt: integer("reviewed_at", { mode: "timestamp_ms" }),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .default(sql`(unixepoch('subsec') * 1000)`),
  },
  (t) => [
    index("position_benchmarks_lookup_idx").on(t.sportId, t.definitionId),
    check("position_benchmarks_value_chk", sql`${t.valueCanonical} > 0`),
    check("position_benchmarks_source_chk", sql`${t.sourceUrl} IS NOT NULL OR ${t.sourceDoi} IS NOT NULL`),
    check("position_benchmarks_sex_chk", sql`${t.sex} IS NULL OR ${t.sex} IN ('male', 'female')`),
    check(
      "position_benchmarks_level_chk",
      sql`${t.competitionLevel} IS NULL OR ${t.competitionLevel} IN ('varsity', 'club', 'other')`,
    ),
  ],
);
