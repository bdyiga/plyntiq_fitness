import { sql } from "drizzle-orm";
import { check, index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { sports } from "./athletes";
import { users } from "./auth";

/**
 * v2 team plan (coach roster, join codes) for varsity and club teams. The
 * tables exist now so v2 needs no rebuild; no v1 route reads or writes them.
 * The athlete owns their data: a membership grants a coach nothing until the
 * athlete adds scopes to `shared_scopes`.
 */
export const teams = sqliteTable(
  "teams",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    sportId: text("sport_id")
      .notNull()
      .references(() => sports.id),
    competitionLevel: text("competition_level").notNull(),
    institutionName: text("institution_name"),
    /** Who set the team up; kept as NULL if that account is deleted. */
    createdByUserId: text("created_by_user_id").references(() => users.id, { onDelete: "set null" }),
    archivedAt: integer("archived_at", { mode: "timestamp_ms" }),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .default(sql`(unixepoch('subsec') * 1000)`),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" })
      .notNull()
      .default(sql`(unixepoch('subsec') * 1000)`),
  },
  (t) => [
    check("teams_level_chk", sql`${t.competitionLevel} IN ('varsity', 'club', 'other')`),
  ],
);

export const teamMemberships = sqliteTable(
  "team_memberships",
  {
    id: text("id").primaryKey(),
    teamId: text("team_id")
      .notNull()
      .references(() => teams.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: text("role").notNull(),
    status: text("status").notNull(),
    /** JSON array of share scopes the athlete has opened to this team's coaches. */
    sharedScopes: text("shared_scopes", { mode: "json" }).$type<string[]>().notNull().default(sql`'[]'`),
    joinedAt: integer("joined_at", { mode: "timestamp_ms" }),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .default(sql`(unixepoch('subsec') * 1000)`),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" })
      .notNull()
      .default(sql`(unixepoch('subsec') * 1000)`),
  },
  (t) => [
    uniqueIndex("team_memberships_team_user_unique").on(t.teamId, t.userId),
    index("team_memberships_user_idx").on(t.userId),
    check("team_memberships_role_chk", sql`${t.role} IN ('owner', 'coach', 'athlete')`),
    check("team_memberships_status_chk", sql`${t.status} IN ('invited', 'active', 'left')`),
  ],
);
