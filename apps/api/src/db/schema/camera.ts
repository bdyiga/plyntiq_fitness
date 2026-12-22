import { sql } from "drizzle-orm";
import { check, index, integer, real, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { assessmentResults } from "./assessments";
import { users } from "./auth";

/**
 * Proof for a sprint timed with Plyntiq's camera timing: the two frames the
 * time was read from and how the video was made. One row per camera-timed
 * result, deleted with it. The video itself never leaves the athlete's phone.
 */
export const cameraTimings = sqliteTable(
  "camera_timings",
  {
    assessmentId: text("assessment_id")
      .primaryKey()
      .references(() => assessmentResults.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** Frame rate of the video file as played, and how much it is slowed down. */
    fps: real("fps").notNull(),
    slowMotion: integer("slow_motion").notNull(),
    /** Seconds into the video of the start and finish frames. */
    startS: real("start_s").notNull(),
    finishS: real("finish_s").notNull(),
    /** Small JPEG stills, as data URLs. */
    startFrame: text("start_frame").notNull(),
    finishFrame: text("finish_frame").notNull(),
    /** SHA-256 of the video file, so the same video can be recognised later. */
    videoSha256: text("video_sha256").notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .default(sql`(unixepoch('subsec') * 1000)`),
  },
  (t) => [
    index("camera_timings_user_idx").on(t.userId),
    check("camera_timings_order_chk", sql`${t.finishS} > ${t.startS}`),
    check("camera_timings_slow_chk", sql`${t.slowMotion} IN (1, 2, 4, 8)`),
  ],
);
