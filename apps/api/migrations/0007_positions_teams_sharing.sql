CREATE TABLE `position_benchmarks` (
	`id` text PRIMARY KEY NOT NULL,
	`sport_id` text NOT NULL,
	`definition_id` text NOT NULL,
	`position_id` text,
	`position_group` text,
	`competition_level` text,
	`statistic` text NOT NULL,
	`value_canonical` real NOT NULL,
	`source_title` text NOT NULL,
	`source_url` text,
	`source_doi` text,
	`sample_description` text,
	`reviewed_at` integer,
	`created_at` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	FOREIGN KEY (`sport_id`) REFERENCES `sports`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`definition_id`) REFERENCES `assessment_definitions`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`position_id`) REFERENCES `sport_positions`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "position_benchmarks_value_chk" CHECK("position_benchmarks"."value_canonical" > 0),
	CONSTRAINT "position_benchmarks_source_chk" CHECK("position_benchmarks"."source_url" IS NOT NULL OR "position_benchmarks"."source_doi" IS NOT NULL),
	CONSTRAINT "position_benchmarks_level_chk" CHECK("position_benchmarks"."competition_level" IS NULL OR "position_benchmarks"."competition_level" IN ('varsity', 'club', 'other'))
);
--> statement-breakpoint
CREATE INDEX `position_benchmarks_lookup_idx` ON `position_benchmarks` (`sport_id`,`definition_id`);--> statement-breakpoint
CREATE TABLE `sport_assessments` (
	`sport_id` text NOT NULL,
	`definition_id` text NOT NULL,
	`sort_order` integer NOT NULL,
	PRIMARY KEY(`sport_id`, `definition_id`),
	FOREIGN KEY (`sport_id`) REFERENCES `sports`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`definition_id`) REFERENCES `assessment_definitions`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `sport_positions` (
	`id` text PRIMARY KEY NOT NULL,
	`sport_id` text NOT NULL,
	`name` text NOT NULL,
	`position_group` text NOT NULL,
	`sort_order` integer NOT NULL,
	`is_active` integer DEFAULT true NOT NULL,
	FOREIGN KEY (`sport_id`) REFERENCES `sports`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `sport_positions_sport_idx` ON `sport_positions` (`sport_id`,`sort_order`);--> statement-breakpoint
CREATE TABLE `team_memberships` (
	`id` text PRIMARY KEY NOT NULL,
	`team_id` text NOT NULL,
	`user_id` text NOT NULL,
	`role` text NOT NULL,
	`status` text NOT NULL,
	`shared_scopes` text DEFAULT '[]' NOT NULL,
	`joined_at` integer,
	`created_at` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	FOREIGN KEY (`team_id`) REFERENCES `teams`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "team_memberships_role_chk" CHECK("team_memberships"."role" IN ('owner', 'coach', 'athlete')),
	CONSTRAINT "team_memberships_status_chk" CHECK("team_memberships"."status" IN ('invited', 'active', 'left'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `team_memberships_team_user_unique` ON `team_memberships` (`team_id`,`user_id`);--> statement-breakpoint
CREATE INDEX `team_memberships_user_idx` ON `team_memberships` (`user_id`);--> statement-breakpoint
CREATE TABLE `teams` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`sport_id` text NOT NULL,
	`competition_level` text NOT NULL,
	`institution_name` text,
	`created_by_user_id` text,
	`archived_at` integer,
	`created_at` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	FOREIGN KEY (`sport_id`) REFERENCES `sports`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`created_by_user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "teams_level_chk" CHECK("teams"."competition_level" IN ('varsity', 'club', 'other'))
);
--> statement-breakpoint
CREATE TABLE `share_links` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`token_hash` text NOT NULL,
	`label` text NOT NULL,
	`scopes` text NOT NULL,
	`expires_at` integer NOT NULL,
	`last_viewed_at` integer,
	`view_count` integer DEFAULT 0 NOT NULL,
	`created_at` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch('subsec') * 1000) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `share_links_token_hash_unique` ON `share_links` (`token_hash`);--> statement-breakpoint
CREATE INDEX `share_links_user_idx` ON `share_links` (`user_id`);--> statement-breakpoint
ALTER TABLE `athlete_profiles` ADD `position_id` text REFERENCES sport_positions(id);--> statement-breakpoint
ALTER TABLE `athlete_profiles` ADD `athlete_status` text;--> statement-breakpoint
ALTER TABLE `athlete_profiles` ADD `competition_level` text;--> statement-breakpoint
CREATE INDEX `athlete_profiles_position_idx` ON `athlete_profiles` (`position_id`);--> statement-breakpoint
-- Must match SPORT_POSITIONS and SPORT_ASSESSMENTS in packages/shared/src/catalog.ts (enforced by test/sport-tests.test.ts).
INSERT INTO `sport_positions` (`id`, `sport_id`, `name`, `position_group`, `sort_order`) VALUES
  ('rugby_union.prop', 'rugby_union', 'Prop', 'forward', 1),
  ('rugby_union.hooker', 'rugby_union', 'Hooker', 'forward', 2),
  ('rugby_union.lock', 'rugby_union', 'Lock', 'forward', 3),
  ('rugby_union.back_row', 'rugby_union', 'Back row (flanker, number 8)', 'forward', 4),
  ('rugby_union.scrum_half', 'rugby_union', 'Scrum-half', 'back', 5),
  ('rugby_union.fly_half', 'rugby_union', 'Fly-half', 'back', 6),
  ('rugby_union.centre', 'rugby_union', 'Centre', 'back', 7),
  ('rugby_union.back_three', 'rugby_union', 'Wing or fullback', 'back', 8),
  ('rugby_league.prop', 'rugby_league', 'Prop', 'forward', 1),
  ('rugby_league.hooker', 'rugby_league', 'Hooker', 'forward', 2),
  ('rugby_league.second_row', 'rugby_league', 'Second row', 'forward', 3),
  ('rugby_league.loose_forward', 'rugby_league', 'Loose forward', 'forward', 4),
  ('rugby_league.halves', 'rugby_league', 'Halfback or five-eighth', 'back', 5),
  ('rugby_league.centre', 'rugby_league', 'Centre', 'back', 6),
  ('rugby_league.back_three', 'rugby_league', 'Wing or fullback', 'back', 7),
  ('rugby_sevens.forward', 'rugby_sevens', 'Forward', 'forward', 1),
  ('rugby_sevens.back', 'rugby_sevens', 'Back', 'back', 2);
--> statement-breakpoint
INSERT INTO `sport_assessments` (`sport_id`, `definition_id`, `sort_order`) VALUES
  ('rugby_union', 'sprint_20m', 1),
  ('rugby_union', 'vertical_jump', 2),
  ('rugby_league', 'sprint_20m', 1),
  ('rugby_league', 'vertical_jump', 2),
  ('rugby_sevens', 'sprint_20m', 1),
  ('rugby_sevens', 'vertical_jump', 2),
  ('other', 'sprint_20m', 1),
  ('other', 'vertical_jump', 2);
