# Selection readiness

One number for how close an athlete's recent tests are to what their position
needs, for example "89% ready for club rugby sevens tryouts". It is calculated
from logged tests and reviewed benchmarks, not by AI. Code:
`packages/analytics/src/readiness.ts` (engine), `apps/web/src/lib/readiness.ts`
and `apps/web/src/components/Readiness.tsx` (screens).

## How the score is worked out

1. **Pick a benchmark for each test** in the sport's test set
   (`sport_assessments`). Only reviewed rows of `position_benchmarks` are used
   (the catalog API serves rows with `reviewed_at` set). Best fit first: the
   athlete's own position, then their position group (forward or back), then
   the whole sport; a row for their own level beats one for any level. A row
   for another position, group or level is never used. When a study gives
   several statistics, the order is median, p50, mean, p75, p90.
2. **Find the athlete's current level** on that test: the middle (median) of
   their last 3 results measured the same way. Results measured different ways
   are never mixed. It uses the most recent method that has 3 results.
3. **Score the test**: for a time, benchmark ÷ theirs; for a height or
   distance, theirs ÷ benchmark; capped at 100% once the benchmark is met.
   3.30 s against 3.00 s is 91%; 45 cm against 50 cm is 90%.
4. **Average** the scores of the tests that have a benchmark. The overall score
   appears only once every one of those tests has 3 same-method results, so a
   score never silently leaves a test out.

Flags shown beside a test: hand timing (reads faster than gates, so the real
gap may be bigger), a latest test more than 3 months old, and a benchmark that
is broader than the athlete's exact position and level.

With no benchmark for any test, the screens say so and show no score. Tests
without a benchmark are listed as "No benchmark" and don't count.

## Where it shows

- Dashboard: a navy readiness card with the score, one bar per test and a link
  to the breakdown.
- `/readiness`: the score, each test against its benchmark with the source,
  what to do next, and how the score is worked out.
- Coach link: only when the athlete shares both their profile and their sprint
  and jump results. It is worked out in the coach's browser from what the link
  already returns, so nothing extra is shared.

## Adding real benchmarks

`position_benchmarks` ships empty: every row needs a published source, a
sample description, and a person's review before it is served. Once reviewed,
add the rows in a new migration (values in the test's canonical unit, s or cm):

```sql
INSERT INTO `position_benchmarks`
  (`id`, `sport_id`, `definition_id`, `position_id`, `position_group`, `competition_level`,
   `statistic`, `value_canonical`, `source_title`, `source_url`, `source_doi`,
   `sample_description`, `reviewed_at`)
VALUES
  ('ru-back-sprint20-club', 'rugby_union', 'sprint_20m', NULL, 'back', 'club',
   'mean', 3.05, 'Author et al. (2020) …', NULL, '10.xxxx/xxxxx',
   'n = 40 club backs, timing gates, grass', 1766448000000);
```

Rules the table enforces: `value_canonical > 0`, a `source_url` or
`source_doi`, and a level of varsity, club, other or NULL. Benchmarks measured
with timing gates should not be compared against hand-timed results without
the hand-timing flag, which the screens already show.

Use `npm run db:generate -- --custom --name position_benchmarks` in
`apps/api` to create an empty migration, paste the rows, then apply it with the
usual migrate commands.

## Demo

The GitHub Pages demo serves made-up benchmarks so the score can be seen. Each
one is titled "Sample benchmark for this demo, not real data" on screen. They
live only in `apps/web/demo/mock-server.ts`, never in a migration.
