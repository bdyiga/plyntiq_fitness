# Selection readiness

One number for how close an athlete's recent tests are to what their position
needs, for example "89% ready for club rugby sevens tryouts". It is calculated
from logged tests and reviewed benchmarks, not by AI. Code:
`packages/analytics/src/readiness.ts` (engine), `apps/web/src/lib/readiness.ts`
and `apps/web/src/components/Readiness.tsx` (screens).

Readiness is off for "No sport, just training" (sport id `training`): it has
no positions or benchmarks, so the benchmarks aren't fetched, Home opens with a
next step from the training log, History takes the Ready tab's place, and
`/readiness` explains that a sport turns it on. Sprint and jump tests can still
be logged and tracked on Translate.

## How the score is worked out

1. **Pick a benchmark for each test** in the sport's test set
   (`sport_assessments`). Only reviewed rows of `position_benchmarks` are used
   (the catalog API serves rows with `reviewed_at` set). Position comes first:
   the athlete's own position, then their position group (forward or back),
   then the whole sport; a row for another position or group is never used.
   Within that, a row for their own level beats one for any level, which
   beats players at another level (most published data is professional or
   international, so a club athlete may only have those; the test is flagged).
   Men's and women's rows are used only for an athlete who chose that group in
   their profile ("Compare my tests with"); rows whose sex the study didn't
   state are kept for reference and never scored. When a study gives several
   statistics, the order is median, p50, mean, p75, p90.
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

With no benchmark for any test, the screens say so and show no score. With
sex-specific benchmarks available but no group chosen, they ask the athlete to
choose one in their profile. Tests
without a benchmark are listed as "No benchmark" and don't count.

## The score over time

`readinessHistory` works the score out again for every day a counted test was
logged, with the same rules and only the tests logged by that day. Nothing is
filled in: before every benchmarked test has 3 same-method results there is no
score, and the graph marks that stretch "Not enough tests yet". A test that
didn't count (a second hand time beside gate times, say) adds no point. Every
point uses the athlete's current profile, so changing position or level
re-scores the past against the new benchmarks. The last point is always
today's score.

The graph covers the last 12 weeks and is drawn in steps, because a score holds
until the next counted test. The scale is at least 20 points tall, so a small
move looks small. When the way a test was measured changes inside the graph,
a flag says so, since that alone can move the score.

## The next step

Home opens with one line (`nextMove` in `apps/web/src/lib/readiness.ts`):

| Situation | Line | Opens |
|---|---|---|
| A test is short of 3 same-method results | Log 1 more sprint test | that test's logging sheet |
| A benchmark isn't met yet | Work on your sprint, the gap, and when to retest | `/readiness` |
| That test, or the one to recheck when all are met, is 3 weeks old or more | Retest your sprint | the logging sheet |
| Every benchmark is met | Hold your level, and when to retest | `/readiness` |
| Men's or women's benchmarks not chosen, or no position | Choose your benchmarks / Add your position | the profile |
| No benchmark for the position | Keep logging your tests | `/log` |

When every benchmark is met, the test done longest ago sets the retest date.

## Where it shows

- Dashboard: the next step, then a navy readiness card with the score, its
  graph over 12 weeks, one bar per test and a link to the breakdown.
- `/readiness`: the score, then each test on a line with the benchmark and the
  last three results (small dots) marked, under a heading that names the biggest gap; the score worked
  out in three drawn steps with the athlete's own numbers; the score over time; and how far to trust
  it (players in the study, and whether they match the athlete's position and
  level). Sources, dates and what to do next are behind "Show more".
- "Try another position" on `/readiness`: the published average for each
  position that has its own, with the athlete's level drawn across. Picking a
  row previews the score for that position; it never changes the profile. It is
  hidden when fewer than three positions have their own benchmark.
- Coach link: only when the athlete shares both their profile and their sprint
  and jump results. It is worked out in the coach's browser from what the link
  already returns, so nothing extra is shared.

## The benchmarks

Migration 0008 seeds 40 rows from the 8 studies approved on 2026-12-22
(Smart 2013, Darrall-Jones 2016, Zabaloy 2021, Sato 2023, Woodhouse 2022,
Yao 2024, Scantlebury 2022, McMahon 2022). The full table, with sample sizes,
spreads and notes, is `docs/benchmarks/approved-2026-12-22.csv`; only its
20 m sprint and vertical jump rows are seeded, since those are the tests the
app has. A study row covering several positions is repeated once per Plyntiq
position. `packages/shared/src/benchmarks.ts` is the same data for the demo,
and a test checks it matches the seed.

Coverage: rugby union (men: sprint and jump by position; women: jump by
position) and rugby league (women: sprint and jump; men: jump), by position
group. Nothing yet for rugby sevens or women's union sprints. Sato 2023 doesn't
state sex, so its two rows are never scored.

## Adding more benchmarks

Every row needs a published source, a sample description, and a person's
review before it is served. Add rows in a new migration (values in the test's
canonical unit, s or cm), and add them to `packages/shared/src/benchmarks.ts`:

```sql
INSERT INTO `position_benchmarks`
  (`id`, `sport_id`, `definition_id`, `position_id`, `position_group`, `competition_level`, `sex`,
   `statistic`, `value_canonical`, `source_title`, `source_url`, `source_doi`,
   `sample_description`, `reviewed_at`)
VALUES
  ('ru-back-sprint20-club', 'rugby_union', 'sprint_20m', NULL, 'back', 'club', 'male',
   'mean', 3.05, 'Author et al. (2020) …', NULL, '10.xxxx/xxxxx',
   'n = 40 club backs, timing gates, grass', 1766448000000);
```

Rules the table enforces: `value_canonical > 0`, a `source_url` or
`source_doi`, a level of varsity, club, other or NULL, and a sex of male,
female or NULL. Benchmarks measured
with timing gates should not be compared against hand-timed results without
the hand-timing flag, which the screens already show.

Use `npm run db:generate -- --custom --name position_benchmarks` in
`apps/api` to create an empty migration, paste the rows, then apply it with the
usual migrate commands.

## Demo

The GitHub Pages demo serves the same approved benchmarks from
`packages/shared/src/benchmarks.ts`. Its sample athlete is a male club wing.
