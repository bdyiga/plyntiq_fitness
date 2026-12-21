# UI and Design System

Follows the owner's *Final UI/UX, Visual Identity & Interactive Experience Specification* v1.0 (2026-12-21). This file records what is built, the decisions taken, and what is still open.

## Design foundation
- **Tokens** (`apps/web/src/index.css`): semantic colours (`bg`, `surface`, `surface-2`, `ink`, `ink-2`, `accent`, `accent-strong`, `on-accent`, `line`, `line-strong`, `up`, `down`, `danger*`, `highlight`) mapped to Tailwind utilities through `@theme`. Light and dark are two separate token sets (Sand & Midnight Navy), not an inversion.
- **Contrast changes from the spec palette:** light secondary text is `#5F6C75` instead of `#66747D` (4.35:1 on the sand background, below WCAG AA); inputs use `line-strong` borders so fields meet the 3:1 non-text contrast rule. Every other value is the spec's.
- **Themes:** Light, Dark, System (Settings → Appearance), stored in `localStorage` as `plyntiq-theme`. `public/theme-init.js` sets `data-theme` before first paint (a file, not inline, because the CSP allows only `'self'` scripts), so there is no wrong-theme flash. Colour fades are switched on only after the first frame. System mode follows OS changes live.
- **Type:** Manrope (variable, self-hosted via `@fontsource-variable/manrope`, SIL Open Font License). Tabular numerals (`.tabular`) for every metric. No display face yet (see open questions).
- **Primitives** (`components/ui.tsx`): `Button` (primary, secondary, danger), `SecondaryButton`, `Field`, `SelectField`, `TextAreaField`, `Card`, `PageHeader`, `Segmented` (radio group with arrow keys), `Flag` (text plus symbol, never colour alone), `EmptyState`, `Skeleton`, `Wordmark` (original mark: a rising stride line).
- **Navigation:** sidebar on desktop (≥ 768 px), bottom tab bar on phones (Dashboard, Translate, Log, History, Settings), 44 px+ targets.
- **Motion:** CSS only (no animation library): 150 ms button feedback, 220 ms theme fades, 400 ms chart draw, scroll reveals on the landing page. All of it is off under `prefers-reduced-motion`.

## Screens
| Screen | Route | Notes |
|---|---|---|
| Landing | `/` | "Your Training. Decoded." hero, live preview card, six-step scroll story, full explorer on a **fictional athlete** (`lib/sample-athlete.ts`, never touches the API) |
| Dashboard | `/dashboard` | Athlete overview, highlights (estimated squat 1RM, 20 m sprint, vertical jump, sessions per week) with change over 4, 8 or 12 weeks, translation insight, recent activity linking to records |
| Performance Translation Explorer | `/performance` | Goal, training metric, performance test, period; two synchronized charts on one timeline; point inspection with the training in the 2 weeks before a test and a link to the record; insight with data-quality flags and limitations; before-and-after split (native range input: touch, mouse, keyboard) |
| Log hub | `/log` | Large one-handed entry points to the existing workout, conditioning and assessment forms |
| Settings | `/settings` | Adds Appearance (theme) |

Chart-heavy routes (`/`, `/dashboard`, `/performance`) are lazy-loaded, so Recharts stays out of the sign-in and logging bundle.

## Analytics (`packages/analytics`)
Deterministic and AI-independent: Epley e1RM (sets of 1–10 reps only), per-session strength series, weekly volume, weekly session-RPE load, assessment series in canonical units, changes and their direction, data-quality rules (fewer than 3 tests, under 4 weeks, mixed methods, hand timing, gaps over 6 weeks), `compareTrainingAndPerformance` and `comparePeriods`. Insight text states what moved together and always says that this doesn't show cause. The squat metric uses the athlete's most-logged squat variation so swapping back and front squats doesn't read as a strength change. Calculated client-side for now; the same functions can back `/api/analytics/*` later.

## Accessibility
Semantic landmarks and headings, labelled controls, visible focus rings, radio-group semantics with arrow keys, charts wrapped in `<figure>` with a caption plus an expandable list of every point (keyboard-selectable), direction shown as ▲/▼ and words.

## Tests
`apps/web/test/redesign.test.tsx` (landing, explorer on fictional data, period and slider, theme persistence, dashboard from API data) and `packages/analytics/tests/analytics.test.ts` (including the spec's squat +12% / sprint −3.1% example and a check that insight text makes no causal claim).

## Not built yet (spec phases 5–7)
- AI Coach interface (needs the M4 backend; the "Plyntiq Intelligence" panel today is calculated, labelled "not AI").
- Historical CSV import interface (needs the M3 import API).
- Restyled workout, conditioning and assessment forms beyond the token swap (search, duplicate set and previous-workout reference exist from M2).
- Visual regression tests and a committed screenshot set; formal WCAG audit; measured Core Web Vitals.
- Athletic photography (see open questions).

## Open questions for the owner
- **Display face:** keep Manrope for headlines, or license an editorial display face?
- **Athletic imagery:** the spec asks for original or licensed photos; none are in the repo. Commission, license a stock set, or stay with drawn graphics?
- **Minimum tests:** the engine needs 3 tests before comparing; keep 3?
