-- "No sport, just training": Plyntiq as a plain training log. No positions or
-- benchmarks; sprint and jump tests can still be logged.
-- Must match packages/shared/src/catalog.ts (enforced by test/catalog.test.ts and test/sport-tests.test.ts).
INSERT INTO `sports` (`id`, `name`) VALUES ('training', 'No sport, just training');
--> statement-breakpoint
INSERT INTO `sport_assessments` (`sport_id`, `definition_id`, `sort_order`) VALUES
  ('training', 'sprint_20m', 1),
  ('training', 'vertical_jump', 2);
