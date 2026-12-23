CREATE TABLE `camera_timings` (
	`assessment_id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`fps` real NOT NULL,
	`slow_motion` integer NOT NULL,
	`start_s` real NOT NULL,
	`finish_s` real NOT NULL,
	`start_frame` text NOT NULL,
	`finish_frame` text NOT NULL,
	`video_sha256` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	FOREIGN KEY (`assessment_id`) REFERENCES `assessment_results`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "camera_timings_order_chk" CHECK("camera_timings"."finish_s" > "camera_timings"."start_s"),
	CONSTRAINT "camera_timings_slow_chk" CHECK("camera_timings"."slow_motion" IN (1, 2, 4, 8))
);
--> statement-breakpoint
CREATE INDEX `camera_timings_user_idx` ON `camera_timings` (`user_id`);--> statement-breakpoint
-- Must match ASSESSMENT_DEFINITIONS in packages/shared/src/catalog.ts (enforced by test/assessments.test.ts).
UPDATE `assessment_definitions` SET `allowed_methods` = '["hand_timed","timing_gates","video_app","plyntiq_camera","other"]' WHERE `id` = 'sprint_20m';
