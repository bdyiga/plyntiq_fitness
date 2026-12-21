# Product Decisions of 2026-12-21: Plan and Status

## Decisions (owner, 2026-12-21)
1. **Users for now: college athletes, 18+**, either on a team or training toward tryouts. The existing 18+ attestation at sign-up already covers the age rule (it stores only that it was ticked; the account's `created_at` records when).
2. **v1 is athletes only**, with an optional **read-only coach share link**. The athlete chooses what a coach sees and can turn the link off.
3. **v2 adds a team plan** (coach roster dashboard, join codes) for varsity and club rugby, with football later. Teams and roles go into the database now so v2 needs no rebuild.
4. **The athlete owns their data.**
5. **The test library is sport-agnostic.** Rugby is one set of tests, positions and benchmarks; football later is new data, not new code.

## Delivered
| Area | What |
|---|---|
| Shared catalog | `SPORT_POSITIONS` (rugby union, league, sevens), `SPORT_ASSESSMENTS` (test set per sport), `ATHLETE_STATUSES`, `COMPETITION_LEVELS`, `SHARE_SCOPES`, `SHARE_LINK_DAYS`, `TEAM_ROLES` |
| Migration `0007` | `sport_positions` and `sport_assessments` (seeded), `position_benchmarks` (empty on purpose), `teams`, `team_memberships`, `share_links`; `athlete_profiles` gains optional `position_id`, `athlete_status`, `competition_level` |
| API | `GET /catalog/sports/:sportId/tests`; `GET/POST /me/shares`, `PATCH/DELETE /me/shares/:id`; public `GET /share/:token`; profile accepts the three new optional fields; export v3 adds `shareLinks` and `teamMemberships` |
| Web | Onboarding asks for position, status and level (all optional); Settings has "Share with a coach"; `/share/:token` is the read-only coach page |
| Tests | `apps/api/test/sharing.test.ts`, `apps/api/test/sport-tests.test.ts`, `apps/web/test/coach-sharing.test.tsx`, new cases in `packages/shared/src/schemas.test.ts` |

## How the coach link works
- The athlete names the link (for example "Coach Ruiz"), picks what it shows (profile, workouts, conditioning, sprint and jump results) and how long it lasts (30, 90, 180 or 365 days). Links always expire.
- The full link is shown **once**. Only a SHA-256 hash of its 256-bit token is stored, so a database leak does not expose working links.
- "Turn off" deletes the link, so it stops working at once. At most 5 links can be active.
- The coach page needs no account. It shows the most recent 50 workouts, 100 conditioning sessions and 100 assessment results within the chosen scopes, and never shows free-text notes, record IDs or the athlete's email.
- Unknown, malformed, expired and turned-off links all return the same 404. Responses carry `noindex` and `no-referrer`.
- Each view updates `view_count` and `last_viewed_at`, which the athlete sees in Settings.

## Teams (v2 groundwork)
`teams` (name, sport, level, optional institution, creator) and `team_memberships` (role `owner | coach | athlete`, status `invited | active | left`, `shared_scopes` defaulting to `[]`). A membership gives a coach nothing until the athlete adds scopes, matching the share link model. No v1 route reads or writes these tables. Deleting an account removes its memberships and leaves teams in place with the creator set to NULL.

## Benchmarks
`position_benchmarks` is deliberately empty. Each row needs a real source (URL or DOI, enforced by a CHECK) and a `reviewed_at` before the API serves it. No numbers were invented. Filling it is a curation task for the owner.

## Open questions for the owner
- Should the coach link default to 180 days, and is 5 active links the right cap?
- Should a coach also see free-text notes if the athlete opts in? (Today: never.)
- Which published sources to use for the first rugby benchmarks.

## Known gaps
- The public share endpoint has no rate limit of its own. Tokens are 256-bit, so guessing is not practical; add Cloudflare rate limiting before beta if abuse shows up.
- `athlete_status` and `competition_level` are validated by the shared schema, not by a table CHECK (adding one makes drizzle-kit rebuild `athlete_profiles`).
