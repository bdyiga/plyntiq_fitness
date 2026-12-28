import { sql } from "drizzle-orm";
import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

/**
 * Who may create an account during the beta. Rows are added by hand in the
 * Cloudflare dashboard (docs/deployment.md, "Inviting testers"), so emails are
 * compared without case or surrounding spaces. An account that already exists
 * doesn't need a row here. A row is removed when its account is deleted.
 */
export const invites = sqliteTable("invites", {
  email: text("email").primaryKey(),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .default(sql`(unixepoch('subsec') * 1000)`),
});

/**
 * How often something happened in one time window (src/lib/limits.ts). The key
 * names the limit, who it counts and the window; it never holds a plain email.
 */
export const usageCounters = sqliteTable("usage_counters", {
  key: text("key").primaryKey(),
  count: integer("count").notNull(),
  expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
});
