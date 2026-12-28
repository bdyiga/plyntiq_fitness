# Authentication and Authorization Design

## Authentication (implemented)
- **Library:** Better Auth 1.7 with the magic-link and email-OTP plugins: sign-in by one-time emailed link or code, no passwords ([ADR 0005](adr/0005-email-link-sign-in.md)). No custom crypto.
- **Sessions:** a random token stored server-side in `sessions` and sent as an `HttpOnly`, `SameSite=Lax` cookie. The cookie is `Secure` with a `__Secure-` prefix in production. Sessions last 7 days and refresh daily. The token is never present in JSON response bodies.
- **Sign-in links:** `POST /api/auth/sign-in/magic-link` emails a link to `/auth/link#token=…` that works once and expires in 15 minutes. Only a SHA-256 hash of the token is stored. The page asks for a tap, then opens `/api/auth/magic-link/verify`, which creates the account on first use (email marked verified) and sets the session cookie. The response is the same for new and known emails.
- **Invite list:** emails go only to addresses in `invites` or `users` (`src/auth/invites.ts`), and a database hook refuses to create an account for an address that isn't invited, whichever way it signs in. Every request does the same work and gets the same answer; the email is sent after the response (`waitUntil`), so failures are logged, not shown. How to add people: [deployment.md](deployment.md#inviting-testers).
- **Sign-in codes:** the same email carries a 6-digit code for `POST /api/auth/sign-in/email-otp` (`{ email, otp, name? }`). It is for the app opened from an iPhone Home Screen, where emailed links open in Safari and sign in there instead. Codes expire with the link, are stored as a SHA-256 hash, work once and stop after 3 wrong tries. A new email replaces the old code, so asking again gives no extra tries at the old one. The plugin's other endpoints are closed (`disabledPaths`).
- **Age and privacy:** new accounts start with `adultConfirmed = false`. The first screen after the link (`/welcome`) posts `{ adultConfirmed: true, privacyPolicyVersion }` to `POST /api/me/consent`, which accepts only the current version. Until then `requireConsent` answers 403 `consent_required` on every route except `GET /api/me`, the consent route and the export. The sign-in request can't set these fields (`input: false`).
- **Account deletion:** `POST /api/auth/delete-user` only sends an email. Its link (`/account/delete#token=…`, valid 1 hour) works only in a browser that holds the athlete's session; opened anywhere else it does nothing and stays usable. It cascades all data.
- **Rate limits** (per IP via `cf-connecting-ip`, stored in D1): link requests 5/10 min, link opens 10/min, code entries 15/10 min, deletion requests 3/10 min, other auth routes 100/min. On top of these, per UTC day: 10 sign-in emails per address (429 `ADDRESS_LIMIT`), and 80 sign-in emails in total (503 `DAILY_EMAIL_LIMIT`), with room kept up to 95 for deletion emails.
- **Email:** a `Mailer` interface. Production sends through Resend when `RESEND_API_KEY` and `MAIL_FROM` are set and **fails closed** otherwise. Development prints links and codes to the Wrangler console.

## Authorization (implemented pattern)
1. `loadSession` resolves the user **only** from the cookie through Better Auth.
2. `requireAuth` returns 401 when there is no user.
3. Handlers get the identity from `requireUserId(c)`. Route params and bodies never carry owner IDs.
4. Repositories take `userId` as their first argument and add `WHERE user_id = ?` to every query. For child rows (sets in a workout), the repository checks the parent's ownership in the same query (`JOIN workouts … AND workouts.user_id = ?`). It returns **404, not 403**, for resources the user doesn't own, so their existence isn't revealed.
5. Request schemas are `.strict()`: unknown keys such as `userId` are rejected with a 400.

### Tests that enforce this
`apps/api/test/authorization.test.ts`: unauthenticated access, forged cookies, a body-smuggled `userId`, and A/B isolation. Every new module must add an equivalent cross-account test (read, update and delete another user's record by ID → 404).

## CSRF
Defence in depth for a same-origin app ([ADR 0001](adr/0001-single-worker-same-origin.md)):
- `SameSite=Lax` cookies
- Better Auth origin checks on `/api/auth/*` (`trustedOrigins = [APP_ORIGIN]`)
- `originCheck` on our own routes: unsafe methods require `Origin === APP_ORIGIN` and `Content-Type: application/json` (JSON can't be sent cross-site without a preflight, and no CORS is configured)
- No state changes on GET

## Later
- Re-consent screen copy for a changed `PRIVACY_POLICY_VERSION` (the gate already sends athletes back to `/welcome`)
- Sign in with Google (Better Auth social provider)
- Optional TOTP 2FA (Better Auth plugin)
- Coach/team roles are out of scope for the MVP. They will need explicit athlete-granted, revocable sharing records.
