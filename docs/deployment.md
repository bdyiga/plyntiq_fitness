# Deployment

The real app is one Cloudflare Worker (API and web app on the same origin) with a D1 database, at **https://plyntiq.bdyiga.com**. It fits the **Workers Free** plan: sign-in uses emailed links and codes, not passwords ([ADR 0005](adr/0005-email-link-sign-in.md)). Deploys run from GitHub Actions, so no keys are kept on anyone's computer.

The deploy adds one address, `plyntiq.bdyiga.com`, to the bdyiga.com domain. It doesn't change bdyiga.com itself or anything served there.

## One-time setup

### 1. Resend (sends the sign-in emails)
1. Create a free account at resend.com.
2. **Domains → Add domain**, and enter `mail.bdyiga.com`. The subdomain keeps it apart from the website and from any email on bdyiga.com.
3. Add the DNS records Resend shows, then press **Verify**. bdyiga.com is on Cloudflare, so Resend can add them for you. Every record should be under `mail.bdyiga.com`; don't edit or remove any existing record.
4. **API keys → Create API key**, permission *Sending access*, limited to that domain. Copy it once; it goes straight into GitHub in step 3.

### 2. Cloudflare
1. **My Profile → API Tokens → Create Token**, and pick the *Edit Cloudflare Workers* template.
2. Under Permissions, press **Add more** and add **Account · D1 · Edit**. Keep the template's other permissions: *Workers Scripts* publishes the app, and *Workers Routes* lets it use `plyntiq.bdyiga.com`.
3. Under **Account Resources**, choose your account. Under **Zone Resources**, choose **Include · Specific zone · bdyiga.com**. Without the zone, the deploy can't add the address.
4. **Continue to summary → Create Token**. Copy it once; it goes straight into GitHub.
5. Copy the **Account ID** from the Workers & Pages overview.

### 3. GitHub (Settings → Secrets and variables → Actions)
Secrets go under the **Secrets** tab and variables under the **Variables** tab.

| Kind | Name | Value |
|---|---|---|
| Secret | `CLOUDFLARE_API_TOKEN` | the token from step 2 |
| Secret | `CLOUDFLARE_ACCOUNT_ID` | the account ID |
| Secret | `RESEND_API_KEY` | the Resend key from step 1 |
| Variable | `MAIL_FROM` | `Plyntiq <signin@mail.bdyiga.com>` |
| Variable | `SUPPORT_EMAIL` | the address athletes write to for help. It's **public**: it shows in the app and on `/support` and `/privacy` |

The app's address isn't a setting: it's written in the code ([Changing the address](#changing-the-address)).

The session-signing secret (`BETTER_AUTH_SECRET`) is generated on the first deploy and kept by Cloudflare; later deploys don't change it.

## Deploying
**Actions → Deploy → Run workflow** (`.github/workflows/deploy.yml`). It tests, builds the web app, checks the address is free, creates the D1 database on the first run (`scripts/prepare-deploy.mjs`), applies migrations, deploys with production settings (`ENVIRONMENT=production`, and the Worker's own `APP_ORIGIN` and `BETTER_AUTH_URL` set to the app's address) and waits for `/api/health` to answer. Cloudflare creates the DNS record and certificate for the address during the first deploy, which can take a few minutes.

**The address check.** When it isn't run by hand in a terminal, `wrangler deploy` takes over a custom domain without asking, even if it already serves another Worker or has its own DNS record. So the script stops first if the address is a whole domain (`bdyiga.com`, `www.bdyiga.com`), belongs to another Worker, or already points somewhere.

### Changing the address
Edit `APP_ADDRESS` at the top of `apps/api/scripts/prepare-deploy.mjs`, merge, and run **Deploy**. Nothing else needs changing for another subdomain of bdyiga.com; the health check follows by itself. For a different domain, add it to the Cloudflare token's Zone Resources first.

Accounts and training data stay: they're in the database, which has nothing to do with the address. What stops working:
- **Sign-ins:** they belong to the old address, so everyone signs in again.
- **Home Screen icons:** they open the old address, so people add the app again.
- **Links already sent:** sign-in emails, coach links and athlete card links. People who share make new links. There's no redirect from the old address.

The last step of the deploy warns if the old address is still attached to the app in Cloudflare.

Read the privacy notice (`apps/web/src/pages/PrivacyPage.tsx`, live at `/privacy`) before the first deploy.

After the first deploy, on the phone you'll use:
1. [Invite yourself](#inviting-testers), open the address, sign in with the link, and sign out.
2. Share → **Add to Home Screen**, open it from there, and sign in with the code.
3. Log a session, then time a slow-motion sprint with the camera.
4. Do the backup drill below while the only account is yours.

## Inviting testers
The beta is invite-only. A sign-in email goes only to an address on the invite list or one that already has an account; anyone else sees the same "Check your email" page and gets nothing. The list lives in the live database, never in this repository, which is public.

**In Cloudflare:** open **D1 SQL database → plyntiq → Console**, paste a line, and press **Execute**.

Invite people (yourself included, if you haven't signed in yet):
```sql
INSERT OR IGNORE INTO invites (email) VALUES ('first@example.com'), ('second@example.com');
```
It works straight away, with no deploy. Plyntiq doesn't write to them: send them the app's address yourself.

See who is invited, and who has joined:
```sql
SELECT email FROM invites;
SELECT email, datetime(created_at / 1000, 'unixepoch') AS joined_utc FROM users;
```

Take back an invite that hasn't been used:
```sql
DELETE FROM invites WHERE email = 'first@example.com';
```
Someone who has already joined keeps their account. Deleting an account in Settings also removes its invite, so that person needs a new one to come back.

**You can't be locked out:** an account that exists can always sign in, and you can always add an address in the console.

Free plan limits to keep in mind: 100,000 requests a day and 10 ms of CPU per request (waiting on the database doesn't count); Resend's free plan sends 3,000 emails a month, 100 a day (a UTC day). The app stops sign-in emails at 80 a day and all emails at 95, and one address gets at most 10 sign-in emails a day; the numbers are in `apps/api/src/lib/limits.ts`. People who are already signed in aren't affected. If Cloudflare reports CPU-limit errors, upgrading to Workers Paid fixes it with no code change.

## Alerts
**Health check** (`.github/workflows/health-check.yml`) opens `/api/health` every 30 minutes, which also reads from the database. If the app doesn't answer after several tries, the run fails, and GitHub emails you. It does nothing before the first deploy.

Set it up once, after the first deploy:
1. In GitHub, **your picture → Settings → Notifications → Actions**: email on, for failed workflows at least.
2. **Actions → Health check → ⋯ → Disable workflow**, then **Enable workflow**. GitHub sends a scheduled workflow's emails to whoever enabled it last, so this makes sure that's you.
3. **Run workflow** with *Fail on purpose* ticked, and check the email arrives.

What it doesn't catch: an error on a single screen while the app still answers, or a sign-in email that Resend refuses (the page can't say so, because the email goes out after it answers). Those are in Cloudflare under **Workers & Pages → plyntiq → Logs**. GitHub also pauses scheduled workflows in a public repository after 60 days with no activity; press **Enable workflow** to carry on.

## Backups
Cloudflare keeps the database's history by itself (D1 Time Travel): **7 days** on the Free plan, 30 on Workers Paid. No copies are stored in GitHub, because this repository is public and files saved by its workflows can be downloaded by others.

**Actions → Restore database** (`.github/workflows/restore-database.yml`) puts the live database back to an earlier moment:
1. Run it with a UTC time, like `2027-01-15T14:30:00Z`, and *confirm* left empty. It checks that a restore point exists and changes nothing.
2. Run it again with `RESTORE` typed in. **Everything saved after that time is lost, for every athlete.**
3. It prints a `previous_bookmark`. To undo the restore, run it once more with that as the restore point.

After a restore, run **Deploy** again if the app was updated since that time (it re-applies database changes), and delete again any account that was deleted since, because the restore brings it back.

**Backup drill, before inviting anyone:** note the UTC time, log a session, wait a minute, restore to the time you noted, and check the session is gone and you can still sign in. Write the date here once it's been done: *not done yet*.

## Local development
`npm run dev` runs the API (`wrangler dev`) and the web app. Without `RESEND_API_KEY`, sign-in links and codes are printed in the Wrangler console instead of emailed.

## Demo site (GitHub Pages)

A clickable demo of the web app runs entirely in the browser on sample data (`apps/web/demo/`: an in-browser stand-in for the API, stored in the visitor's `localStorage`, nothing sent to a server). It is published to GitHub Pages by `.github/workflows/demo-pages.yml` on every push to `main` that touches the web app or shared packages, or by hand from the Actions tab.

One-time setup in the repository: **Settings → Pages → Build and deployment → Source: GitHub Actions**. The site is then at `https://bdyiga.github.io/plyntiq_fitness/`.

The demo doesn't use the live site's security headers (`apps/web/public/_headers`), so a feature that works there can still be blocked on the live site. Check new browser features against that file.

Build it locally with `npm run build:demo --workspace @plyntiq/web` (output in `apps/web/dist-demo/`).
