# UI and Design System

Follows the owner's *Final UI/UX, Visual Identity & Interactive Experience Specification* v1.0 (2026-12-21). This file records what is built, the decisions taken, and what is still open.

## Design foundation
- **Tokens** (`apps/web/src/index.css`): semantic colours (`bg`, `surface`, `surface-2`, `ink`, `ink-2`, `accent`, `accent-strong`, `on-accent`, `line`, `line-strong`, `up`, `down`, `danger*`, `highlight`, plus `night`, `night-ink`, `night-ink-2`, `night-line`, `sand`, `on-sand`, `on-sand-2` for the landing page's navy panels) mapped to Tailwind utilities through `@theme`. Light and dark are two separate token sets (Sand & Midnight Navy), not an inversion.
- **Contrast changes from the spec palette:** light secondary text is `#5F6C75` instead of `#66747D` (4.35:1 on the sand background, below WCAG AA); inputs use `line-strong` borders so fields meet the 3:1 non-text contrast rule. Every other value is the spec's.
- **Themes:** Light, Dark, System (Settings → Appearance), stored in `localStorage` as `plyntiq-theme`. `public/theme-init.js` sets `data-theme` before first paint (a file, not inline, because the CSP allows only `'self'` scripts), so there is no wrong-theme flash. Colour fades are switched on only after the first frame. System mode follows OS changes live.
- **Type:** Manrope (variable, self-hosted via `@fontsource-variable/manrope`, SIL Open Font License). Tabular numerals (`.tabular`) for every metric. Manrope only, by decision (see Decided).
- **Primitives** (`components/ui.tsx`): `Button` (primary, secondary, danger), `SecondaryButton`, `Field`, `SelectField`, `TextAreaField`, `Card`, `PageHeader`, `Segmented` (radio group with arrow keys), `Flag` (text plus symbol, never colour alone), `EmptyState`, `Skeleton`, `Wordmark` (original mark: a rising stride line).
- **Navigation:** sidebar on desktop (≥ 768 px), bottom tab bar on phones (Dashboard, Translate, Log, History, Settings), 44 px+ targets.
- **Motion:** CSS only (no animation library): 150 ms button feedback, 220 ms theme fades, 400 ms chart draw, scroll reveals on the landing page. All of it is off under `prefers-reduced-motion`.

## Buttons
One component family in `apps/web/src/components/ui.tsx`, styled in `index.css` (`.sweep`):

| Use | Component | Look |
|---|---|---|
| The main action on a screen | `<Button>` (variant `primary`, the default) | **Sweep pill**: outlined pill; on hover, keyboard focus or press a filled layer sweeps in from the left (`clip-path`, 450 ms) carrying its own copy of the label, so the words never disappear. Optional `arrow` nudges right. Press scales to 0.97 |
| A main action that navigates | `<ButtonLink to=…>`, `<ButtonAnchor href=…>` | Same sweep pill on a link |
| On a navy band | `variant="inverse"` | Sweep pill in the band's text colour |
| On a night panel (navy in both themes, landing page) | `variant="night"` | Sand outline and fill, navy label on the fill |
| Secondary and destructive | `variant="secondary"`, `variant="danger"`, `<SecondaryButton>` | Plain pills, no sweep |

Props: `size` (`sm`, `md`, `lg`), `wide` (full width; on by default for `<Button>`), `arrow`. Colours come from `--p-sweep` and `--p-on-sweep` (navy and sand in light, light blue and dark navy in dark). The sweep copy and the arrow are `aria-hidden`, so screen readers read the label once. Touch screens get the sweep on press only; reduced motion turns the transitions off. Disabled buttons stay outlined at 55% opacity.

To use it on a new page: `import { Button, ButtonLink } from "../components/ui"`, then `<Button type="submit">Save</Button>` or `<ButtonLink to="/register" arrow>Start Tracking</ButtonLink>`.

## Screens
| Screen | Route | Notes |
|---|---|---|
| Landing | `/` | **Night blueprint**: a navy hero with a faint grid (navy in both themes, darker in dark), "Decoded." unscrambling once on load in a sand block, three short lines (Log the lift. Run the test. See what moved.), a drawn rugby pitch with callout lines to three cards (squat, sprint, the calculated insight). Below it the page is graph paper (`.paper-grid`): a ghost race of the first and latest 20 m sprint at their real times, two linked charts (pick a week, both charts mark the latest value up to it), and the full explorer. All on a **fictional athlete** (`lib/sample-athlete.ts`, never touches the API). Under reduced motion nothing scrambles, floats or races |
| App frame | all signed-in screens | Night panel side rail on desktop and navy top bar and tab bar on phones, sand pill for the current screen; the work area is faint graph paper (`.paper-grid`). Sign-in screens and the coach share page sit on graph paper too |
| Dashboard | `/dashboard` | Navy header card with the athlete, sport, goal and a "Log a session" sweep pill (`night`), then athlete overview, highlights (estimated squat 1RM, 20 m sprint, vertical jump, sessions per week) with change over 4, 8 or 12 weeks, translation insight, recent activity linking to records |
| Performance Translation Explorer | `/performance` | Goal, training metric, performance test, period; two synchronized charts on one timeline; point inspection with the training in the 2 weeks before a test and a link to the record; insight with data-quality flags and limitations; before-and-after split (native range input: touch, mouse, keyboard) |
| Coach | `/coach` | Six suggested questions plus free text (300 characters). Each answer is calculated from the athlete's own logs (`lib/coach.ts`): the answer first, the numbers behind it, a small chart, what it means, limits and evidence, a next step and follow-up questions. Two data points get "Too early to say for sure"; questions it can't calculate get a plain "I can only answer questions I can calculate". No AI yet; the M4 backend can replace the wording later without changing the screen |
| Import | `/import` | CSV import for tests, conditioning or strength workouts: template to download or copy, file up to 1 MB and 1,000 rows, a preview of every row with problems and possible duplicates flagged, nothing saved until the athlete confirms. Rows are checked with the same shared schemas as the forms and saved through the existing create endpoints (`lib/csv-import.ts`) |
| Log hub | `/log` | Large one-handed entry points to the workout, conditioning and assessment forms, plus a link to Import |
| Settings | `/settings` | Adds Appearance (theme) |

Chart-heavy routes (`/`, `/dashboard`, `/performance`, `/coach`) and `/import` are lazy-loaded, so Recharts stays out of the sign-in and logging bundle.

## Analytics (`packages/analytics`)
Deterministic and AI-independent: Epley e1RM (sets of 1–10 reps only), per-session strength series, weekly volume, weekly session-RPE load, assessment series in canonical units, changes and their direction, data-quality rules (fewer than 3 tests, under 4 weeks, mixed methods, hand timing, gaps over 6 weeks), `compareTrainingAndPerformance` and `comparePeriods`. Insight text states what moved together and always says that this doesn't show cause. The squat metric uses the athlete's most-logged squat variation so swapping back and front squats doesn't read as a strength change. Calculated client-side for now; the same functions can back `/api/analytics/*` later.

## Accessibility
Semantic landmarks and headings, labelled controls, visible focus rings, radio-group semantics with arrow keys, charts wrapped in `<figure>` with a caption plus an expandable list of every point (keyboard-selectable), direction shown as ▲/▼ and words.

## Tests
`apps/web/test/coach-import.test.tsx` (CSV parsing, validation and grouping; Coach intents, answers, two-point and can't-answer cases; both screens end to end), `apps/web/test/redesign.test.tsx` (landing, explorer on fictional data, period and slider, theme persistence, dashboard from API data) and `packages/analytics/tests/analytics.test.ts` (including the spec's squat +12% / sprint −3.1% example and a check that insight text makes no causal claim).

## Not built yet (spec phases 5–7)
- AI-written Coach explanations and the reviewed evidence library (M4). The Coach screen is built; its answers are calculated today.
- A server-side bulk import endpoint (M3). Import works today by saving rows one at a time, which is fine at 1,000 rows.
- Automated visual regression tests. They need a headless browser download that this build environment blocks; the screenshot set below is the baseline to compare against.
- Formal WCAG audit and measured Core Web Vitals on a deployed build.

## Screenshots
`docs/screenshots/` holds the current screens on made-up data (test user "Jordan Test"): dashboard, translation explorer and Coach on desktop; dashboard (dark), Log, Import and the sprint test form on a phone.

## Decided (Dec 21)
- **Type:** Manrope only, no separate display face.
- **Imagery:** drawn graphics; no photos for now.
- **Minimum tests:** 3 tests before the engine compares; two points are shown as a direction, not a trend.
