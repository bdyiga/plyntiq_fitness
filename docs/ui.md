# UI and Design System

Follows the owner's *Final UI/UX, Visual Identity & Interactive Experience Specification* v1.0 (2026-12-21). This file records what is built, the decisions taken, and what is still open.

## Design foundation
- **Tokens** (`apps/web/src/index.css`): semantic colours (`bg`, `surface`, `surface-2`, `ink`, `ink-2`, `accent`, `accent-strong`, `on-accent`, `line`, `line-strong`, `up`, `down`, `danger*`, `highlight`, plus `night`, `night-ink`, `night-ink-2`, `night-line`, `sand`, `on-sand`, `on-sand-2` for the landing page's navy panels) mapped to Tailwind utilities through `@theme`. Light and dark are two separate token sets (Sand & Midnight Navy), not an inversion.
- **Contrast changes from the spec palette:** light secondary text is `#5F6C75` instead of `#66747D` (4.35:1 on the sand background, below WCAG AA); inputs use `line-strong` borders so fields meet the 3:1 non-text contrast rule. Every other value is the spec's.
- **Themes:** Light, Dark, System (Settings → Appearance), stored in `localStorage` as `plyntiq-theme`. `public/theme-init.js` sets `data-theme` before first paint (a file, not inline, because the CSP allows only `'self'` scripts), so there is no wrong-theme flash. Colour fades are switched on only after the first frame. System mode follows OS changes live.
- **Type:** Manrope (variable, self-hosted via `@fontsource-variable/manrope`, SIL Open Font License). Tabular numerals (`.tabular`) for every metric. Manrope only, by decision (see Decided).
- **Primitives** (`components/ui.tsx`): `Button` (primary, secondary, danger), `SecondaryButton`, `Field`, `SelectField`, `TextAreaField`, `Card`, `PageHeader`, `Segmented` (pill-shaped radio group with arrow keys; `wide` shares the full width), `ShowMore` (native `<details>`, closed by default), `Flag` (text plus symbol, never colour alone), `EmptyState`, `Skeleton`, `Sheet` (a panel from the bottom on phones, a dialog on desktop), `Wordmark` (original mark: a rising stride line).
- **Navigation:** sidebar on desktop (≥ 768 px), bottom tab bar on phones (Home, Translate, Ready, Coach, Log); History and Settings are icons in the phone top bar. 44 px+ targets.
- **Fewer words:** a screen leads with a number or a drawing and a few words. Explanations, sources, dates and exact values go in `ShowMore`. Three things are never hidden there: a data-quality flag, "Same period, not proof of cause." and an error.
- **Motion:** CSS only (no animation library): 150 ms button feedback, 220 ms theme fades, the sprint race at its real times, the flip of the athlete card. All of it is off under `prefers-reduced-motion`.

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
| Landing | `/` | **Night blueprint**: a navy hero with a faint grid (navy in both themes, darker in dark), the question "Is your training making you better at your sport?" with "better" in a sand block, one line on what the app tracks, three drawn steps (Log the lift, Run the test, See what moved) and a race of the first and latest 20 m sprint at their real times. Below it the page is graph paper (`.paper-grid`): two linked charts (pick a week, both charts mark the latest value up to it), and the full explorer. All on a **fictional athlete** (`lib/sample-athlete.ts`, never touches the API). Under reduced motion nothing races |
| App frame | all signed-in screens | Night panel side rail on desktop (sand pill for the current screen, the landing headline at the foot), navy top bar and tab bar on phones; the work area is faint graph paper (`.paper-grid`). Sign-in screens and the coach share page sit on graph paper too |
| Dashboard | `/dashboard` | One line with the next step, the readiness card with the score over 12 weeks, then four tiles (estimated squat max, 20 m sprint, vertical jump, sessions per week) each with its change and a small graph over 4, 8 or 12 weeks, the translation insight, and a 12-week calendar (tap a day for what was logged; recent activity behind Show more). After a quick log it shows the score before and after, with Undo |
| Performance Translation Explorer | `/performance` | Titled "Is it paying off?". Training metric, performance test and period as pills (the profile goal sets the starting pair); two charts on one timeline with a slider that reads both at any date; Show more lists every value, linked to its record, and the training in the 2 weeks before each test; insight with data-quality flags and limitations; a race between the first and latest sprint timed the same way, or a jump comparison; before-and-after split. Both sliders are native range inputs: touch, mouse, keyboard |
| Selection readiness | `/readiness` | See [readiness.md](readiness.md) |
| Athlete card | `/card` | The card turns over to show the two video frames behind the time. See [camera-timing.md](camera-timing.md) |
| Coach | `/coach` | Titled "Ask your data". Six picture buttons plus free text (300 characters), one answer at a time. Each answer is calculated from the athlete's own logs (`lib/coach.ts`): the answer in a word or two and a chart first; what it means, the numbers behind it, limits, evidence and a next step behind Show more. Two data points get "Too early to say for sure"; questions it can't calculate get a plain "I can only answer questions I can calculate". No AI yet; the M4 backend can replace the wording later without changing the screen |
| Import | `/import` | CSV import for tests, conditioning or strength workouts: template to download or copy, file up to 1 MB and 1,000 rows, a preview of every row with problems and possible duplicates flagged, nothing saved until the athlete confirms. Rows are checked with the same shared schemas as the forms and saved through the existing create endpoints (`lib/csv-import.ts`) |
| Log hub | `/log` | Titled "Log it". An unfinished workout comes first, then **Quick note**, then **Start from**: the latest different sessions, each one tap from a filled-in tick list, and New workout. Lift, Sprint, Jump and Conditioning open a sheet with big steppers and sliders that start from the last entry (`components/QuickLog.tsx`); the timing method must be chosen the first time. `/log?open=sprint` opens a sheet directly. Saves use the same schemas and endpoints as the full forms. Below: Camera sprint, Import past records. After Finish the saved workout shows here with Undo |
| Tick list | `/workouts/new` | Full screen, without the tab bar. Each exercise shows its weight and one button per set, filled in from last time. Tap a set to tick it, **Tick all** for the whole exercise. Tap the weight or a ticked set to change it in a sheet; a change carries on to the sets still open. Note and another day sit behind one link below the exercises. Every tap is saved on the phone, so nothing is lost if the app closes. Works with no signal: see [offline.md](offline.md) |
| Quick note | `/workouts/note` | Full screen. A text box, then one question at a time about what's missing, with last time's numbers offered as answers. Ends on the tick list with every set ticked, the athlete's own words under each exercise, and lines it couldn't use under "Not added". Fixed rules, not AI: see [quick-notes.md](quick-notes.md) |
| Edit workout | `/workouts/:id/edit` | The full form, now only for changing a saved workout |
| Settings | `/settings` | Profile (sport, position, goal, units), Appearance (theme), coach links, export, help and privacy, delete |
| Privacy, Support | `/privacy`, `/support` | Plain reading pages, open without an account. Linked from sign-in, the confirmation screen, the landing footer and Settings |

Chart-heavy routes (`/`, `/dashboard`, `/performance`, `/readiness`, `/card`, `/coach`), camera timing and `/import` are lazy-loaded, so they stay out of the sign-in bundle.

## Charts
`components/charts.tsx` (lines, bars, sparklines) and `components/visuals.tsx` (race, jump, before and after, calendar) are drawn as SVG with no chart library.

- One series per chart, never two scales on one plot. Two measures get two charts on the same timeline.
- Up is always better: sprint times are plotted with faster at the top, and the label says so.
- The marker's shape shows how a test was measured: filled for gates, mats and other devices, hollow for hand timing, diamond for camera timing. A key names the ones in view.
- Weekly totals are bars from zero. The readiness score is a step (`components/ScoreHistory.tsx`), because it holds until the next counted test, on a scale at least 20 points tall. Everything else is a line on its own range.
- Every drawing has a text label, and its values are in a table or list behind Show more.
- A race or before-and-after compares only results measured the same way, or carries a "Mixed methods" flag.

## Analytics (`packages/analytics`)
Deterministic and AI-independent: Epley e1RM (sets of 1–10 reps only), per-session strength series, weekly volume, weekly session-RPE load, assessment series in canonical units, changes and their direction, data-quality rules (fewer than 3 tests, under 4 weeks, mixed methods, hand timing, gaps over 6 weeks), `compareTrainingAndPerformance` and `comparePeriods`. Insight text states what moved together and always says that this doesn't show cause. The squat metric uses the athlete's most-logged squat variation so swapping back and front squats doesn't read as a strength change. Calculated client-side for now; the same functions can back `/api/analytics/*` later.

## Accessibility
Semantic landmarks and headings, labelled controls, visible focus rings, radio-group semantics with arrow keys, drawings labelled in text with their values listed behind Show more, direction shown as ▲/▼ and words.

## Tests
`apps/web/test/coach-import.test.tsx` (CSV parsing, validation and grouping; Coach intents, answers, two-point and can't-answer cases; both screens end to end), `apps/web/test/redesign.test.tsx` (landing, explorer on fictional data, period and slider, theme persistence, dashboard from API data), `apps/web/test/quick-log.test.tsx` (saving, choosing a method, undo, chart ticks), `apps/web/test/tick-list.test.tsx` (the tick list, with its taps counted), `apps/web/test/offline.test.tsx` and `apps/web/test/service-worker.test.ts` (logging and opening with no signal), `apps/web/test/readiness.test.tsx` and `packages/analytics/tests/analytics.test.ts` (including the spec's squat +12% / sprint −3.1% example and a check that insight text makes no causal claim).

## Not built yet (spec phases 5–7)
- AI-written Coach explanations and the reviewed evidence library (M4). The Coach screen is built; its answers are calculated today.
- A server-side bulk import endpoint (M3). Import works today by saving rows one at a time, which is fine at 1,000 rows.
- Automated visual regression tests. They need a headless browser download that this build environment blocks; the screenshot set below is the baseline to compare against.
- Formal WCAG audit and measured Core Web Vitals on a deployed build.

## Screenshots
`docs/screenshots/` holds the current screens on made-up data (the demo's "Jordan Sample"): landing, dashboard, translation explorer and Coach on desktop; dashboard (light and dark), translation explorer, readiness, athlete card, Log, the tick list (dark), the sprint sheet (dark) and Import on a phone.

## Decided (Dec 21)
- **Type:** Manrope only, no separate display face.
- **Imagery:** drawn graphics; no photos for now.
- **Minimum tests:** 3 tests before the engine compares; two points are shown as a direction, not a trend.
