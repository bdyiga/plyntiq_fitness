# Prioritized Backlog and Roadmap

Planning estimate at 15–20 h/week. These are targets, not commitments.

## M1: Secure foundation (weeks 1–2) ✅
Monorepo, Worker and SPA on one origin, D1 and migrations, Better Auth, onboarding and profile, export, deletion, authorization pattern, CI, docs.

## M2: Tracking (weeks 3–4) ✅
1. Unit conversion module (`packages/shared/units.ts`) with tests: kg↔lb, m/km/mi, s, cm/in
2. Exercise catalog seed (lower-body flags) and custom exercises
3. Workouts and sets CRUD, plus cross-account tests
4. Conditioning CRUD, plus cross-account tests
5. Assessment definitions (20 m sprint, vertical jump) and results CRUD, with method and conditions
6. Logging UIs (mobile-first): quick-add set, repeat last workout
7. History lists and edit/delete
8. Extend the export to include the new records

## Dec 21 decisions ✅
College athletes 18+ (on a team or aiming for tryouts); optional position, status and level in the profile; read-only coach share links; sport-agnostic test sets and positions (rugby seeded); `teams` and `team_memberships` tables for the v2 team plan; benchmark table ready for curated sources. See [decisions-2026-12-21.md](decisions-2026-12-21.md).

## M3: Analytics + translation (weeks 5–7)
1. `packages/analytics`: volume, e1RM, PRs, frequency, consistency, percent change, sRPE (fixture-tested)
2. Analytics endpoints
3. Progress charts (Recharts): e1RM trend, weekly volume and frequency, sprint and jump history with method markers
4. Translation engine plus data-quality flags
5. Performance Translation report page
6. Fixed-template CSV import: upload → validate → preview → confirm; SHA-256 duplicate check; provenance; undo
7. CSV export with formula-injection protection

## M4: AI coach (weeks 8–9)
1. Verify current Workers AI models that support function calling; build the provider abstraction
2. Allow-listed tools (`getStrengthProgression`, …) wrapping the analytics endpoints
3. Answer schema (direct answer, measurements, changes, interpretation, limitations, evidence, next step) plus output validation (every number in the answer must appear in the tool results)
4. Curated evidence table (5–10 hand-verified sources)
5. Usage logging, per-user caps, graceful fallback
6. Evaluation suite (see the master prompt §10)

## M5: Private beta (weeks 10–11)
Email provider plus verification, production deployment, monitoring and alerts, published privacy notice, security checklist, onboarding of about 5 rugby athletes, feedback form.

## M6: Hardening (weeks 12–14)
Playwright E2E (register → log → report → coach), performance pass, backup and restore drill, deploy automation (GitHub Actions → `wrangler deploy` on tag), release review.

## Benchmark accuracy (planned Dec 23)
The readiness score works, but its benchmarks fit our users loosely: most of the 8 approved studies tested professional, international or academy players, measured in different ways. Two fixes, in order:

1. **College club and varsity benchmarks.** Collect our own reference data from teams that agree to test, all measured the same way: 20 m sprint on timing gates (or Plyntiq camera timing, one start rule for everyone) and countermovement jump on one device type. Record position, level, sex and test date; store only group summaries in `position_benchmarks` (mean, spread, n), never one athlete's results, and only with each athlete's consent. Aim for at least 20 players per position group and level before a row is used. Until then, keep the published rows and their "another level" flag.
2. **Score by where an athlete sits among players, not a plain ratio.** Today a test scores benchmark ÷ yours (capped at 100%), which shrinks real sprint gaps: 10% slower reads as 91%. Use each benchmark's spread (the studies report standard deviations; add an `sd_canonical` column) to place the athlete as a percentile of the studied group, and show "faster than about X% of club backs". Keep the ratio as a fallback for rows with no spread, and say which one a score uses.

Known gaps to fill alongside:
- No women's rugby union sprint benchmarks (women's union has jumps only).
- Nothing for rugby sevens.
- No US college data; Sato 2023 (Japanese university) is left out because it doesn't state sex.
- Jump methods differ (force plate vs jump mat), and sprint starts differ (first movement vs breaking a beam). Match the method and start style to each benchmark, or flag the difference.
- Smart 2013's DOI is still unconfirmed, and its data is from 2004–2007.

See [readiness.md](readiness.md) for how the score works today.

## Quick notes with AI
Quick notes are built with fixed rules. Next: run the [AI test](quick-notes.md#the-ai-test), and add a model only if it does better than the rules did. What that takes is in [quick-notes.md](quick-notes.md#ai-in-the-app-if-it-passes).

## Deferred (not MVP)
Forecasting/ML, RAG with Vectorize, MCP, Strava/Garmin/Apple Health, team plan v2 (coach roster dashboard, join codes; tables already exist), football test set, flexible CSV column mapping (unless time allows in M3), 2FA.
