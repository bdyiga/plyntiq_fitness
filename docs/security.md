# Threat Model and Security Checklist

## Assets
Athlete credentials, sessions, training and assessment history (personal data, sometimes health-adjacent), imported files, AI prompts and outputs, and the Cloudflare account and its secrets.

## Trust boundaries
Browser ↔ Worker (untrusted input) · Worker ↔ D1 · Worker ↔ AI provider (data leaves our control) · CSV files and free-text notes (untrusted content that may contain prompt injection).

## Threats (STRIDE-style) and mitigations
| Threat | Mitigation | Status |
|---|---|---|
| Credential stuffing / brute force | No passwords; one-time 15-minute links and codes stored as hashes; 3 tries per code; per-IP limits on requests, opens and code entries | ✅ tested |
| Strangers signing up, or using up the day's emails | Invite list: only invited emails and existing accounts get an email, and only invited emails can create an account; 80 sign-in emails a day in total and 10 per address, kept in D1 | ✅ tested |
| Session theft through XSS | HttpOnly cookie; token stripped from JSON; CSP (`script-src 'self'`; `media-src` also allows `blob:` so camera timing can play the athlete's own video); React escaping; no `dangerouslySetInnerHTML` | ✅ (CSP applies to assets via `_headers`) |
| CSRF | SameSite=Lax; Origin check; JSON-only; Better Auth trusted origins | ✅ tested |
| IDOR / cross-account access | Identity taken from the session only; user-scoped repositories; strict schemas; 404 on foreign IDs; sets may only reference global or own exercises; pagination cursors carry no ownership | ✅ tested for profile, exercises, workouts, conditioning and assessments; **required for imports (M3)** |
| Account enumeration | Link requests give the same answer, after the same database work, to invited, known and unknown emails; the email itself is sent after the answer, so timing doesn't show it either. Limits count every address, known or not | ✅ tested |
| SQL injection | Drizzle parameterized queries; no raw SQL with interpolated input | ✅ |
| Oversized payloads / DoS | 64 KB body limit; per-route upload limits later; Cloudflare edge protection | ✅ |
| Information leakage in errors and logs | Safe error envelope; logs record only the error name and message; no bodies | ✅ |
| Secrets exposure | Secrets in `.dev.vars` (git-ignored) or `wrangler secret`; no secrets in vars | ✅ |
| CSV formula injection (exports) | Prefix cells starting with `= + - @ \t \r` with `'` | M3 |
| Malicious uploads | Content sniffing, size limit, row cap, streaming parse, no storage of raw files beyond the job | M3 |
| Prompt injection via notes or imports | Notes never go into system instructions; tool outputs are delimited as data; model can only call allow-listed, user-scoped tools; output validated against tool numbers | M4 |
| AI data leakage | Minimum fields sent to the model; no email or name; no cross-user context; usage logged without prompt text | M4 |
| AI cost abuse | Per-user daily request and token caps; global budget alarm | M4 |
| Someone else using the same phone | What the browser keeps for logging with no signal is filed per account, read only for the signed-in athlete, and removed at sign-out and account deletion; a sign-in that ran out hides it; the service worker never keeps API answers; a waiting workout names its athlete, and the API refuses it for anyone else ([offline.md](offline.md)) | ✅ tested |
| Coach share link leak or guessing | 256-bit random token; only its SHA-256 stored; links always expire (≤ 365 days); athlete can turn off instantly; same 404 for every invalid link; `noindex`, `no-referrer`, `no-store`; scopes chosen by the athlete; notes, IDs and email never shared; 30 opens a minute per network (an IPv6 /64 counts as one) | ✅ tested |
| Account takeover through email links | Single use, short expiry, hashed at rest; landing pages need a tap so mail scanners can't use them; deletion links need the athlete's session | ✅ tested |

## Pre-beta checklist
- [x] Cross-account tests (profile)
- [x] Session invalidation on sign-out
- [x] Cascade deletion verified
- [ ] Email provider configured (Resend; accounts are only made through an emailed link or code)
- [x] First deploy done: it sets `BETTER_AUTH_SECRET`, and `APP_ORIGIN` and `BETTER_AUTH_URL` to `https://plyntiq.bdyiga.com`
- [ ] Health-check alert switched on and tested ([deployment.md](deployment.md#alerts))
- [x] Fits the Workers Free CPU budget without passwords ([ADR 0005](adr/0005-email-link-sign-in.md))
- [ ] Verified sending domain in Resend before the beta
- [x] Cross-account tests for exercises, workouts, conditioning and assessments (M2): GET/PATCH/DELETE on foreign IDs → 404, foreign exercise in a set → 400, foreign cursor → no rows, cascade on account deletion
- [x] Share links: cross-account change/delete → 404, expiry, turn-off, scope filtering, no notes or email, cascade on deletion (2026-12-21)
- [x] Rate limit on `GET /api/share/:token` (2026-12-28, counted in D1; see below)
- [x] Invite list and daily email limits (2026-12-28)
- [ ] Cross-account tests for imports (M3)
- [ ] Upload fuzzing and formula-injection tests
- [ ] AI prompt-injection and leakage evaluation suite passing
- [x] `npm audit` reviewed (2026-12-28; see below)
- [ ] Dependabot alerts, secret scanning and push protection switched on in the repository's settings
- [ ] D1 Time Travel / backup restore rehearsed (workflow ready, [drill](deployment.md#backups) not done yet)
- [ ] Privacy notice (`/privacy`) read and approved by the owner

## Rate limits: why D1 and not Cloudflare's binding
Cloudflare's [rate limiting binding](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/) is approximate and counts separately in each Cloudflare location. Its documentation doesn't say whether the Free plan includes it, and [one project's tests](https://github.com/joiha-steven/plumblog/issues/197) found that a Free account accepts it but never refuses anything. So the coach-link and email limits are counted in D1 (`usage_counters`), which works the same on every plan and in the tests. Each count is one atomic statement, and a network that is over its limit causes no more writes.

What this doesn't cover: a flood from many networks at once. That is Cloudflare's edge protection, plus the Free plan's own daily caps (100,000 requests, 100,000 database rows written), after which requests fail until midnight UTC rather than costing money.

## Dependency review, 2026-12-28
Fixed by updating:

| Package | Advisory | Did it reach the live app? |
|---|---|---|
| hono 4.13.14 → 4.13.28 | [Wildcard middleware can be skipped for some routes](https://github.com/advisories/GHSA-h7mg-cq63-vhpq), plus five others | The app uses wildcard middleware, so this one could. Every private route also checks the session itself, so it wouldn't have opened anyone's data. The other five are in parts of hono the app doesn't use |
| better-auth 1.7.14 → 1.7.32 | [Phone numbers claimed before they're verified](https://github.com/advisories/GHSA-q747-mqgr-4gh7) | No: the app has no phone sign-in |
| react-router 8.5.0 → 8.5.5 | [Denial of service](https://github.com/advisories/GHSA-2rq8-3rm6-2w8f) and [prototype pollution](https://github.com/advisories/GHSA-qhgm-jj2j-75wj) | No: both are in server rendering, and this app renders in the browser |
| vite 8.3.5 → 8.4.6 | [Code execution through a dev server open to the network](https://github.com/advisories/GHSA-p4f5-76q4-ffq7) (critical) | No, but it did affect a computer running `npm run dev:phone` |
| parse5, semver | Denial of service | No: tests and tools only |

Still listed by `npm audit`, none of them in the deployed app:
- **`esbuild` inside `drizzle-kit`** (moderate): only matters while drizzle-kit's own development server runs, and we only use `generate`. The newest drizzle-kit still brings it in; the "fix" npm offers is a years-old version.
- **`miniflare`, `undici`, `ws`, `sharp` and `zod` inside `wrangler` and `@cloudflare/vitest-pool-workers`** (high): the local simulator used for development and tests. `@cloudflare/vitest-pool-workers` gets no more updates: it was renamed to `@cloudflare/vitest-plugin`. Moving to that and updating `wrangler` with it is the next step.
