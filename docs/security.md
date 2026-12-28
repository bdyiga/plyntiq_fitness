# Threat Model and Security Checklist

## Assets
Athlete credentials, sessions, training and assessment history (personal data, sometimes health-adjacent), imported files, AI prompts and outputs, and the Cloudflare account and its secrets.

## Trust boundaries
Browser ↔ Worker (untrusted input) · Worker ↔ D1 · Worker ↔ AI provider (data leaves our control) · CSV files and free-text notes (untrusted content that may contain prompt injection).

## Threats (STRIDE-style) and mitigations
| Threat | Mitigation | Status |
|---|---|---|
| Credential stuffing / brute force | No passwords; one-time 15-minute links and codes stored as hashes; 3 tries per code; per-IP limits on requests, opens and code entries | ✅ tested |
| Session theft through XSS | HttpOnly cookie; token stripped from JSON; CSP (`script-src 'self'`; `media-src` also allows `blob:` so camera timing can play the athlete's own video); React escaping; no `dangerouslySetInnerHTML` | ✅ (CSP applies to assets via `_headers`) |
| CSRF | SameSite=Lax; Origin check; JSON-only; Better Auth trusted origins | ✅ tested |
| IDOR / cross-account access | Identity taken from the session only; user-scoped repositories; strict schemas; 404 on foreign IDs; sets may only reference global or own exercises; pagination cursors carry no ownership | ✅ tested for profile, exercises, workouts, conditioning and assessments; **required for imports (M3)** |
| Account enumeration | Link requests answer the same for new and known emails | ✅ tested |
| SQL injection | Drizzle parameterized queries; no raw SQL with interpolated input | ✅ |
| Oversized payloads / DoS | 64 KB body limit; per-route upload limits later; Cloudflare edge protection | ✅ |
| Information leakage in errors and logs | Safe error envelope; logs record only the error name and message; no bodies | ✅ |
| Secrets exposure | Secrets in `.dev.vars` (git-ignored) or `wrangler secret`; no secrets in vars | ✅ |
| CSV formula injection (exports) | Prefix cells starting with `= + - @ \t \r` with `'` | M3 |
| Malicious uploads | Content sniffing, size limit, row cap, streaming parse, no storage of raw files beyond the job | M3 |
| Prompt injection via notes or imports | Notes never go into system instructions; tool outputs are delimited as data; model can only call allow-listed, user-scoped tools; output validated against tool numbers | M4 |
| AI data leakage | Minimum fields sent to the model; no email or name; no cross-user context; usage logged without prompt text | M4 |
| AI cost abuse | Per-user daily request and token caps; global budget alarm | M4 |
| Coach share link leak or guessing | 256-bit random token; only its SHA-256 stored; links always expire (≤ 365 days); athlete can turn off instantly; same 404 for every invalid link; `noindex`, `no-referrer`, `no-store`; scopes chosen by the athlete; notes, IDs and email never shared | ✅ tested (no dedicated rate limit yet) |
| Account takeover through email links | Single use, short expiry, hashed at rest; landing pages need a tap so mail scanners can't use them; deletion links need the athlete's session | ✅ tested |

## Pre-beta checklist
- [x] Cross-account tests (profile)
- [x] Session invalidation on sign-out
- [x] Cascade deletion verified
- [ ] Email provider configured (Resend; accounts are only made through an emailed link or code)
- [ ] First deploy done: it sets `BETTER_AUTH_SECRET`, and `APP_ORIGIN` and `BETTER_AUTH_URL` to `https://app.bdyiga.com`
- [ ] Health-check alert switched on and tested ([deployment.md](deployment.md#alerts))
- [x] Fits the Workers Free CPU budget without passwords ([ADR 0005](adr/0005-email-link-sign-in.md))
- [ ] Verified sending domain in Resend before the beta
- [x] Cross-account tests for exercises, workouts, conditioning and assessments (M2): GET/PATCH/DELETE on foreign IDs → 404, foreign exercise in a set → 400, foreign cursor → no rows, cascade on account deletion
- [x] Share links: cross-account change/delete → 404, expiry, turn-off, scope filtering, no notes or email, cascade on deletion (2026-12-21)
- [ ] Rate limit on `GET /api/share/:token` (Cloudflare rate limiting binding)
- [ ] Cross-account tests for imports (M3)
- [ ] Upload fuzzing and formula-injection tests
- [ ] AI prompt-injection and leakage evaluation suite passing
- [ ] `npm audit` reviewed; Dependabot enabled
- [ ] D1 Time Travel / backup restore rehearsed (workflow ready, [drill](deployment.md#backups) not done yet)
- [ ] Privacy notice (`/privacy`) read and approved by the owner
