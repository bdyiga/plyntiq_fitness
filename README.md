# Plyntiq

**Is your training making you better at your sport?** Find out from your own lifts, sprints, jumps and conditioning.

Built first for college rugby athletes, 18 and over, and open to anyone who just wants to train: pick "No sport, just training" at sign-up to use it as a plain workout log, with no positions, benchmarks or readiness score. Plyntiq shows how changes in their training line up with changes in their tests. Every number is calculated from their own records with plain, tested formulas. It never claims that one change caused another.

**[Try the demo](https://bdyiga.github.io/plyntiq_fitness/)**: the web app on sample data. It runs in your browser and sends nothing to a server.

<p>
  <img src="docs/screenshots/dashboard-phone-light.png" width="190" alt="Home: the next step on top, then a 93% readiness ring, a graph of the score over 12 weeks and a bar for each test">
  <img src="docs/screenshots/translate-phone-light.png" width="190" alt="Progress: squat and sprint charts on one timeline with a slider under them">
  <img src="docs/screenshots/readiness-phone-light.png" width="190" alt="Ready: each test on a line against its published benchmark">
  <img src="docs/screenshots/tick-list-phone-dark.png" width="190" alt="Logging a workout: tick off each set, with weights filled in from last time, in dark mode">
</p>

## What it does

Screens lead with a number or a picture. The explanation, sources and exact values sit behind **Show more**.

- **Home:** one line on what to do next, your readiness score and how it moved over 12 weeks, a tile and small graph for squat, sprint, jump and sessions, and a 12-week training calendar.
- **Progress:** squat strength, leg volume or conditioning charted against sprint or jump on one timeline, a race between your first and latest sprint, and a before-and-after split at any date.
- **Ready:** your recent tests scored against published rugby benchmarks for your position, the score over time, and each study with its sample size and how far to trust it. How it works: [docs/readiness.md](docs/readiness.md).
- **Ask:** six questions, or type your own, answered with calculations from your logs. This is not AI. Questions it can't calculate get told so.
- **Log:** start from a past workout and tick off the sets, type a quick note ("squat 4x5 100") that turns into sets for you to check, or add a lift, sprint, jump or conditioning session from one sheet with undo, or import a CSV that shows every row before saving. Workouts can be logged with no signal. How it works: [docs/offline.md](docs/offline.md), [docs/quick-notes.md](docs/quick-notes.md). Notes are read by fixed rules, not AI.
- **Camera timing:** film a 20 m sprint and mark the first and last frames. The video stays on the phone. How it works: [docs/camera-timing.md](docs/camera-timing.md).
- **Athlete card:** your best camera-timed sprint with the two frames that prove it, to share as a link or a picture.
- **Coach links:** read-only and always expiring. You choose what each one shows, and your notes are never included.
- **Your data:** export everything as JSON, or delete the account and all its records.

## Status

- **Live as a private beta** at [plyntiq.bdyiga.com](https://plyntiq.bdyiga.com). Only invited emails can sign up; anyone can try the demo.
- **Working:** everything above, on phones and desktop, in light and dark.
- **Not built yet:** AI-written coach explanations, the team plan for coaches (its tables exist) and football tests. See [docs/backlog.md](docs/backlog.md).
- **Benchmark limits:** most of the published numbers come from professional or international players, and none from US college teams. There are none yet for rugby sevens, women's union sprints or men's league sprints, so those tests show no score.

## Stack

| Layer | Choice |
| --- | --- |
| Frontend | React 19, TypeScript, Vite 8, Tailwind 4, React Router 8, TanStack Query |
| API | Cloudflare Workers, Hono, Zod |
| Database | Cloudflare D1 (SQLite), Drizzle ORM, SQL migrations |
| Auth | Better Auth (emailed sign-in links and codes via Resend, HTTP-only session cookies) |
| Charts | Hand-drawn SVG components, no chart library |
| Tests | Vitest 4 (`@cloudflare/vitest-pool-workers` for the API, jsdom + Testing Library for the web app) |

One Worker serves both the SPA (Workers Static Assets) and `/api/*`. Everything is on the same origin, so there is no CORS and cookies are first-party.

## Repository layout

```
apps/api            Cloudflare Worker: Hono routes, Better Auth, Drizzle schema, migrations
apps/web            React SPA
apps/web/offline    The service worker that opens the app with no signal
apps/web/demo       The sample-data demo: an in-browser stand-in for the API
packages/analytics  Strength, load, comparison and readiness calculations (no AI)
packages/shared     Zod schemas, units, catalog, benchmarks and DTO types used by both apps
docs/               PRD, architecture, schema, API, security, design, roadmap, ADRs
```

## Prerequisites

- Node.js 24, the version CI uses (see `.nvmrc`); `package.json` accepts 22 and up
- npm 12, through `npx` as below. It enforces the `allowScripts` list in `package.json`: only esbuild, workerd and fsevents may run install scripts.

## Local development

```bash
npx -y npm@12.2.1 ci                              # install
cp apps/api/.dev.vars.example apps/api/.dev.vars  # then set BETTER_AUTH_SECRET (openssl rand -base64 32)
npm run db:migrate:local                          # create local D1 tables + seed catalog
npm run dev                                       # API on :8787, web on :5173 (open this one)
```

To try it on a phone, run `npm run dev:phone` and scan the QR code it prints. It serves the dev app through a temporary Cloudflare quick tunnel (`https://*.trycloudflare.com`, stops on Ctrl+C), so it works on any network. Anyone with the link can reach it while it runs, so use test data only.

Vite proxies `/api` to the Worker, so the browser only talks to `http://localhost:5173`.

Sign-in is invite-only here too. Invite a made-up address once, then sign in with it. The link and code are printed in the terminal, not emailed.

```bash
npm exec --workspace @plyntiq/api -- wrangler d1 execute DB --local --command "INSERT INTO invites (email) VALUES ('you@example.com')"
```

To build the demo, run `npm run build:demo --workspace @plyntiq/web` (output in `apps/web/dist-demo/`). It is published to GitHub Pages when changes to the web app or shared packages reach `main`.

## Tests

```bash
npm test          # all workspaces
npm run typecheck
```

- `apps/api/test`: integration tests that run inside workerd against a real local D1, with migrations applied. They cover sign-in links and codes, the age and privacy confirmation, sign-out, the invite list, email limits, rate limiting, cross-account isolation (profile and every training record type), coach links, camera timing, positions and benchmarks, validation, pagination, CSRF, export and cascading deletion.
- `apps/web/test`: sign-up, the privacy and support pages, the live site's security settings, logging and its undo, logging with no signal, history, camera timing, the athlete card, readiness, the translation explorer, coach answers, CSV import, coach links and themes.
- `packages/analytics/tests`: the calculations, the readiness score, and a check that insight text never claims a cause.
- `packages/shared/src/*.test.ts`: schemas, unit conversion and camera-timing rules.

CI runs the type checks, all tests and the web build on every pull request.

## Database changes

1. Edit `apps/api/src/db/schema/*.ts`
2. `npm run db:generate` (drizzle-kit writes `apps/api/migrations/NNNN_*.sql`)
3. Review the SQL, then `npm run db:migrate:local`

## Deployment

Merging doesn't update the live app. To do that, run **Actions → Deploy → Run workflow** on GitHub. Setup, invites, alerts and backups are in [docs/deployment.md](docs/deployment.md).

## Documentation

- [Product requirements](docs/PRD.md)
- [Architecture](docs/architecture.md) and [ADRs](docs/adr/)
- [Database schema](docs/database.md)
- [Authentication and authorization](docs/auth.md)
- [API specification](docs/api.md)
- [Analytics engine](docs/analytics.md)
- [Selection readiness and benchmarks](docs/readiness.md) ([the approved study table](docs/benchmarks/approved-2026-12-22.csv))
- [Camera timing and the athlete card](docs/camera-timing.md)
- [Logging with no signal](docs/offline.md)
- [Quick notes](docs/quick-notes.md)
- [UI and design system](docs/ui.md)
- [Threat model and security checklist](docs/security.md)
- [Privacy and data handling](docs/privacy.md)
- [Backlog and roadmap](docs/backlog.md)
- [Deployment](docs/deployment.md)
- [Phase 1](docs/phase-1.md) and [Phase 2](docs/phase-2.md) plans and status
- [2026-12-21 decisions: coach links, positions, teams](docs/decisions-2026-12-21.md)
