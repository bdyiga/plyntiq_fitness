# ADR 0005: Email sign-in links instead of passwords

**Status:** accepted (2026-12-22). Supersedes [ADR 0003](0003-password-hashing-cpu.md).

## Context
The Workers Free plan allows 10 ms of CPU per request. Password sign-in hashes with scrypt, which is slow on purpose; measured in the local Workers runtime it took 77–100 ms per sign-up, so it needs Workers Paid (ADR 0003). The app also had no email provider, so password resets couldn't be sent.

Measured the same way (time minus database wait, 1 ms resolution, warm isolate), the other requests took 2–5 ms: session checks, saving and listing records, the coach share view. Better Auth's magic-link plugin took about 2 ms to send a link and 5 ms to open one (creating the user and session).

## Decision
- Sign-in is by one-time emailed link (Better Auth `magicLink`), valid 15 minutes, stored only as a SHA-256 hash. The same request signs in a known email and creates an account for a new one, so the response never reveals which.
- Emails go through Resend's HTTP API. `RESEND_API_KEY` is a Worker secret; `MAIL_FROM` is on a domain verified in Resend.
- Links point at the web app (`/auth/link#token=…`, `/account/delete#token=…`), which asks for one tap before calling the API. Mail scanners that open links (for example Microsoft Safe Links on university email) would otherwise use up the link. The token is in the URL fragment, so it isn't sent to the server or in `Referer` when the page loads.
- The 18+ attestation and privacy-notice acceptance move from the sign-up form to the first screen after the first link (`POST /api/me/consent`). Until then, every training-data route answers 403 `consent_required`.
- Account deletion always goes through an emailed link that must be opened in the signed-in browser (`deleteUser.sendDeleteAccountVerification`).
- Better Auth and the database handle are built once per isolate, not per request (about 1 ms saved, up to 8 ms on spikes).
- The data export is assembled in the browser: `GET /api/me/export` returns the account and small sections, and workouts, conditioning and test results come from their list endpoints, 50 per page (a page of 100 workouts with 12 sets took up to 8 ms).

## Consequences
- No passwords to hash, leak, reset or rate-limit; reset pages are gone.
- Signing in needs access to email, and the beta needs a verified sending domain. Resend's free plan: 3,000 emails a month, 100 a day.
- The first request after Cloudflare starts an isolate took 13–40 ms locally. Cloudflare documents "some built-in flexibility" for occasional overruns but doesn't guarantee it; if production errors show CPU limits, Workers Paid is the fallback, with no code change.
- "Sign in with Google" can be added later as a social provider; its callback does network calls (not counted) and a signature check (well under 1 ms).

## Update 2026-12-28: a code beside the link
An app opened from an iPhone Home Screen doesn't share sign-ins with Safari, and emailed links open in Safari, so the link alone could never sign that app in. Each sign-in email now also carries a 6-digit code (Better Auth `emailOTP`), typed in the window that asked for it. It has the same 15 minutes, is stored as a hash, allows 3 wrong tries and is replaced by the next email. A 6-digit code is easier to guess than the link's 32-letter token, so entries are also limited per IP, and the plugin's other endpoints are closed. No new tables: codes use `verifications`.
