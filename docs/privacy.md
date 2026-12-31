# Privacy and Data Handling

The notice athletes read and accept is the page at `/privacy` (`apps/web/src/pages/PrivacyPage.tsx`, version 2026-12-28). It is a plain-language draft that hasn't had a legal review. Keep it in step with this file, and bump `PRIVACY_POLICY_VERSION` when a change matters to athletes: everyone is then asked to accept it again.

## What we collect (M1)
| Data | Why | Retention |
|---|---|---|
| Name, email | Account and sign-in link emails | Until the account is deleted |
| Invited email address (`invites`, added by the owner during the beta) | Knowing who may join | Until the account is deleted or the invite is taken back |
| Sign-in link and code hashes, deletion link hashes | Authentication | 15 minutes (sign-in) or 1 hour (deletion), single use |
| Adult attestation, privacy-notice version, timestamps | Legal basis and audit | Until the account is deleted |
| Sport, goal, unit preferences | Personalisation | Until the account is deleted |
| Session IP and user agent | Security (session list, abuse) | Session lifetime (≤ 7 days after expiry) |
| Rate-limit counters (keyed by IP and path) | Abuse prevention | Rolling window |
| Daily and per-minute counters (keyed by a SHA-256 of the email someone typed, or by the network a coach link was opened from) | Email limits and abuse prevention | One day or one minute, then cleared the next time a counter starts |

Training records (custom exercises, workouts and sets, conditioning sessions, sprint and jump results with how and where they were measured, and free-text notes) are stored until the athlete deletes them or their account (M2). Later milestones add imports, and AI usage metadata (token counts only, no prompt text, 90 days).

Optional profile fields (2026-12-21): position, whether the athlete is on a team or training for tryouts, and team level.

Optional benchmark group (2026-12-22): men's or women's benchmarks, chosen by the athlete. It is used only to pick which published benchmarks the readiness score compares them with, is shown on a coach link only with the profile scope, and is never inferred.

**Coach share links:** the athlete chooses what each link shows and for how long (30–365 days), and can turn it off at any time. A coach sees only those records, never notes or email. We store a hash of the link, its label, scopes, expiry, and a view count with the last view time (no coach IP or identity with the link; the coach's network address is counted for a minute to stop repeated tries). Team tables exist for the v2 team plan; a membership shares nothing until the athlete opts in.

**Camera timing (2026-12-22):** the sprint video stays on the athlete's phone. Plyntiq stores the two frames they mark (small JPEG stills, which show the athlete), the frame timing and a SHA-256 of the video file. A coach link shows the frames only when the athlete turns on "Video frames of camera-timed sprints". Frames are deleted with the result or the account and are included in the export.

**Kept on the athlete's own device (2026-12-28):** so logging works with no signal, the browser keeps the athlete's name, email and profile, their 30 latest workouts, the exercise list, an unfinished workout or quick note, and any workout waiting to be saved. It is filed per account and removed at sign-out and at account deletion on that device. The notice says so; its version was not bumped, because nothing new reaches Plyntiq or anyone else. See [offline.md](offline.md).

**Not collected:** date of birth, sex (beyond the optional benchmark group above), body measurements, location or device sensors.

## Athlete rights
- **Export:** Settings → Export my data, a full JSON file built in the browser from `GET /api/me/export` and the record lists.
- **Deletion:** Settings → Delete account emails a link; opening it on the signed-in device deletes everything at once, cascading in D1. D1 Time Travel keeps point-in-time history for 7 days on the Workers Free plan and 30 on Workers Paid, after which the data is gone. The notice says up to 30 days, so it stays true on either plan.

## Email (sign-in links and codes)
Sign-in and deletion emails are sent through Resend (resend.com), which receives the recipient's address, the subject and the message text with the link and code. No training data is sent. The privacy notice names Resend and Cloudflare.

## AI processing (M4)
Only the structured analytics results needed for a question are sent, without name or email. Workers AI runs on Cloudflare's network. If an external provider is added, it must be disclosed and must not train on our data.

## Historical data from other athletes
If records are contributed on behalf of other athletes, we need explicit permission from each athlete, confirmation that the contributor has authority to share, documented permitted uses (no model training unless separately consented), no public identifiable exposure, and support for deletion requests.

## Operational rules
- No production data on developer machines. Debugging uses synthetic data.
- Logs never contain request bodies, notes or measurements.
- Temporary import data is deleted when the job is confirmed or after 24 hours, whichever comes first.
