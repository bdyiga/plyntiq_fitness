# API Specification

Base path `/api`. JSON only. Authentication uses the session cookie set by `/api/auth/*`.

**Error envelope** (all non-auth routes):
```json
{ "error": { "code": "validation_failed", "message": "Request validation failed", "issues": [{ "path": "primarySportId", "message": "…" }] } }
```
Codes: `unauthenticated` 401, `forbidden_origin` 403, `consent_required` 403, `not_found` 404, `validation_failed` 400, `conflict` 409, `wrong_account` 409, `payload_too_large` 413, `unsupported_media_type` 415, `too_many_requests` 429, `internal_error` 500. Better Auth routes use Better Auth's own error shape.

## Implemented (M1)

| Method | Path | Auth | Description |
|---|---|---|---|
| GET | `/health` | – | `{ "status": "ok" }` when the app and its database answer, otherwise 503 `{ "status": "error" }` |
| POST | `/auth/sign-in/magic-link` | – | `{ email, name?, callbackURL?, newUserCallbackURL?, errorCallbackURL? }` → emails a one-time link and a 6-digit code; same answer for every email, but only invited addresses and existing accounts get one. 429 `ADDRESS_LIMIT` or 503 `DAILY_EMAIL_LIMIT` when the day's emails are used up (replaced email + password, 2026-12-22) |
| GET | `/auth/magic-link/verify` | – | `?token=…` plus the callback URLs → sets the cookie and redirects (JSON without callbacks) |
| POST | `/auth/sign-in/email-otp` | – | `{ email, otp, name? }` → signs in with the code and sets the cookie (creates the account on first use; 403 `INVITE_REQUIRED` if the address isn't invited) |
| POST | `/auth/sign-out` | ✓ | clears the session |
| GET | `/auth/get-session` | – | the current session (token removed) or `null` |
| POST | `/auth/delete-user` | ✓ | `{}` → emails a deletion link; nothing is deleted yet |
| GET | `/auth/delete-user/callback` | ✓ | `?token=…&callbackURL=…` → deletes the account and all data; needs the athlete's session |
| GET | `/catalog/sports` | – | `{ sports: [{ id, name }] }` |
| GET | `/catalog/goals` | – | `{ goals: [{ id, name, quality }] }` |
| GET | `/me` | ✓ | `MeDto`: `{ user, profile \| null }`; `user.consentRequired` is true until the 18+ and privacy confirmation |
| POST | `/me/consent` | ✓ | `{ adultConfirmed: true, privacyPolicyVersion }` (current version only). Until it's done, other data routes answer 403 `consent_required` |
| PUT | `/me/profile` | ✓ | `{ primarySportId, primaryGoalId, preferredWeightUnit, preferredDistanceUnit }` (strict) → `{ profile }` |
| GET | `/me/export` | ✓ | JSON attachment with all of the user's data (no credentials); `exportFormatVersion` 2 adds `customExercises`, `workouts`, `conditioning` and `assessmentResults` |

## Implemented (M2)

All routes require a session. Request bodies are strict (unknown keys such as `userId`, `loadKg` or `valueCanonical` are rejected with 400), and canonical values are always computed by the server. An ID that belongs to another athlete returns the same 404 as one that does not exist.

| Method | Path | Description |
|---|---|---|
| GET | `/exercises` | `{ exercises: ExerciseDto[] }`: the global catalog plus the athlete's own (archived excluded) |
| POST | `/exercises` | `{ name, category, isLowerBody }` → 201 `{ exercise }`; 409 `conflict` if the name (case-insensitive) matches one of theirs or a global exercise |
| DELETE | `/exercises/:id` | Custom exercises only → `{ result: "deleted" | "archived" }` (archived when sets reference it) |
| GET | `/workouts` | `Page<WorkoutDto>`, newest `workoutDate` first, sets nested |
| POST | `/workouts` | `{ id?, workoutDate, notes?, sets: [{ exerciseId, reps, loadValue, loadUnit, rpe? }] }` (1–100 sets) → 201 `{ workout }`. `id` is a UUID made on the phone: sending the same one again answers 200 with the workout already saved and changes nothing; 409 `conflict` if another account has it |
| GET | `/workouts/:id` | `{ workout }` |
| PATCH | `/workouts/:id` | any of `{ workoutDate, notes, sets }`; `sets` replaces every set, in order → `{ workout }` |
| DELETE | `/workouts/:id` | 204; sets are deleted with it |
| GET | `/conditioning` | `Page<ConditioningSessionDto>` |
| POST | `/conditioning` | `{ sessionDate, type, durationS, distanceValue?, distanceUnit?, sessionRpe, notes? }` → 201 `{ session }` |
| GET / PATCH / DELETE | `/conditioning/:id` | `{ session }` / partial update (distance value and unit change together) / 204 |
| GET | `/assessments/definitions` | `{ definitions: AssessmentDefinitionDto[] }` |
| GET | `/assessments` | `Page<AssessmentResultDto>`; optional `?definitionId=` |
| POST | `/assessments` | `{ definitionId, assessedOn, value, unit, method, surface?, footwear?, conditionsNote?, notes? }` → 201 `{ result }` |
| GET / PATCH / DELETE | `/assessments/:id` | `{ result }` / partial update re-validated against the definition (`definitionId` cannot change) / 204 |

**Workouts from the waiting list:** requests to `/workouts` may carry `x-plyntiq-athlete`, the ID of the athlete who logged the workout. If someone else is signed in, the answer is 409 `wrong_account` and nothing is saved. See [offline.md](offline.md).

Validation highlights: reps are whole numbers from 1 to 100; set RPE is 1–10 in half steps (optional); load is ≥ 0 (0 = bodyweight); session RPE is 0–10 on the CR-10 scale; duration is from 0 to 24 h; dates must be real and no later than tomorrow (UTC). DTOs are in `packages/shared/src/api-types.ts` and the schemas in `schemas.ts`.

**Pagination:** list endpoints take `?limit` (1–100, default 20) and `?cursor`, and return `{ items, nextCursor }`. Pass `nextCursor` back until it is `null`. The cursor is an opaque keyset position (date, created time, ID) that carries no ownership, so a cursor from another account returns nothing extra.

## Implemented (2026-12-21 decisions)

| Method | Path | Auth | Description |
|---|---|---|---|
| GET | `/catalog/sports/:sportId/tests` | – | `SportTestsDto`: `{ sportId, assessments: definitionId[], positions, benchmarks }` (only reviewed benchmarks; empty today) |
| PUT | `/me/profile` | ✓ | now also accepts optional `positionId` (must belong to `primarySportId`), `athleteStatus` (`on_team`/`tryouts`) and `competitionLevel` (`varsity`/`club`/`other`); missing, null or `""` mean not set |
| GET | `/me/shares` | ✓ | `{ shares: ShareLinkDto[] }`, unexpired only, never with tokens |
| POST | `/me/shares` | ✓ | `{ label, scopes: ("profile"\|"workouts"\|"conditioning"\|"assessments")[], expiresInDays: 30\|90\|180\|365 }` → 201 `{ share, path }`; `path` (`/share/<token>`) is returned only here. 400 past 5 active links |
| PATCH | `/me/shares/:id` | ✓ | `{ label?, scopes? }` → `{ share }` |
| DELETE | `/me/shares/:id` | ✓ | 204; the link stops working at once |
| GET | `/share/:token` | token | `SharedViewDto`: athlete name, label, and only the chosen scopes; no notes, record IDs or email. Same 404 for unknown, malformed, expired and turned-off links; 429 with `Retry-After` past 30 opens a minute from one network. `X-Robots-Tag: noindex` |
| GET | `/me/export` | ✓ | `exportFormatVersion` 3 adds `shareLinks` (no tokens or hashes) and `teamMemberships` |
| GET | `/me/export` | ✓ | `exportFormatVersion` 4 (2026-12-22): account, profile, custom exercises, share links and memberships, plus `pagedSections` naming the list endpoints for workouts, conditioning and test results. The web app pages those in (50 at a time) and saves one file with the same keys as v3 |

## Planned

| Milestone | Endpoints |
|---|---|
| M3 | `GET /analytics/strength?exercise=…&from=&to=` · `/analytics/conditioning` · `/analytics/assessments/:definitionId` · `GET /analytics/translation?goal=…` |
| M3/M4 | `POST /imports` (multipart, ≤ 1 MB) → preview + errors · `POST /imports/:id/confirm` · `DELETE /imports/:id` (rolls back the records) |
| M4 | `POST /coach/messages` `{ question }` → `{ answer: { sections… }, toolResults, dataQuality }` |

IDs in paths are always ownership-checked (404 if not owned).
