# Logging with No Signal

An athlete who has opened Plyntiq signed in once can open it with no signal, log a workout with the tick list and finish it. The workout is saved to the account when Plyntiq is open with a signal again.

**When it saves:** on opening Plyntiq, on coming back to it, when the phone reports a signal, and every 30 seconds while it's open. Not while it's closed: iPhones have no background sync for web apps, so the app says "It goes to your account when you open Plyntiq with a signal" and promises no more.

**What needs a signal:** signing in, History, Home's charts, and the sprint, jump, conditioning and single lift sheets.

## Pieces
| Piece | Where | What it does |
|---|---|---|
| Service worker | `apps/web/offline/sw.js`, written to `/sw.js` by `offline/plugin.ts` at build time | Keeps the app's own files so it opens. Never touches `/api/*`, and leaves `/share/*`, `/auth/*` and `/account/*` to the network |
| Phone record | `src/lib/device-store.ts` | One `localStorage` record per athlete: the unfinished workout, a quick note being typed, the waiting list, and the last profile, exercise list and 30 latest workouts |
| Waiting list | `src/lib/waiting-workouts.ts` | The only way a tick-list workout reaches the API, with or without a signal |
| Notices | `components/WaitingNotice.tsx`, `FinishedCard.tsx` | Say what is waiting and what to do about it |

## Rules
- **Never saved twice.** The phone makes the workout's ID. If the answer to a save gets lost, sending it again finds the stored workout (`POST /workouts`, [api.md](api.md)).
- **Never saved to someone else.** Records are filed by athlete, only the signed-in athlete's list is sent, and each request names its athlete in `x-plyntiq-athlete`; the API answers 409 `wrong_account` on a mismatch.
- **Nothing dropped silently.** A workout the API refuses stays on the phone with the reason, to fix or delete. No answer, a server error or a limit means it is tried again.
- **Undo after finishing** takes the workout back to the tick list. If it may have reached the account, a removal goes on the waiting list too.
- **A sign-in that ran out** keeps the unfinished and waiting workouts, and removes the kept profile and records, so the app can't open as that athlete. The sign-in screen says how many workouts are waiting. They go out when the same athlete signs in.
- **Signing out** sends what's waiting first. If that fails it asks before deleting it, then clears the record.
- **Deleting the account** clears the record when the emailed link brings the browser back. Workouts still waiting are deleted with it.
- **Storage refused** (private browsing, full phone): the workout lives until the app closes. After Finish the Log screen says it isn't saved yet and to keep Plyntiq open.

## Updates
Pages are fetched from the server first, with a 4 second wait before the kept page opens, so a deploy reaches everyone with a signal. Each build has its own `/sw.js` with a new version; an app left open moves to it at the next change of screen, never in the middle of one. `/sw.js` itself is served with `Cache-Control: no-cache`. If a deploy is half done when a phone asks, the new version is not kept and the next visit tries again.

The development server and the demo have no service worker.

## Check on a real iPhone
Automated tests cover the rules above, not Safari. After a deploy, from the Home Screen icon:

1. Open Plyntiq with a signal and sign in. Close it.
2. Turn on airplane mode, open it, log a workout and tap Finish. It should say the workout is on this phone.
3. Close it, turn airplane mode off and open it. The notice should go, and History should show the workout once.
