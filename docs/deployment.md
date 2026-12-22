# Deployment

The real app is one Cloudflare Worker (API and web app on the same origin) with a D1 database. It fits the **Workers Free** plan: sign-in uses emailed links, not passwords ([ADR 0005](adr/0005-email-link-sign-in.md)). Deploys run from GitHub Actions, so no keys are kept on anyone's computer.

## One-time setup

### 1. Resend (sends the sign-in emails)
1. Create a free account at resend.com.
2. **Domains → Add domain.** Use a domain you own; a subdomain such as `mail.your-domain.com` keeps it apart from your personal email.
3. Add the DNS records Resend shows (a DKIM record, and SPF/MX records for the bounce address) where the domain's DNS is managed, then press **Verify**. If the domain is on Cloudflare, Resend can add them for you.
4. **API keys → Create API key**, permission *Sending access*, limited to that domain. Copy it once; it goes straight into GitHub in step 3.

### 2. Cloudflare
1. Open **Workers & Pages** in the dashboard once, so the account has its `workers.dev` address.
2. **My Profile → API Tokens → Create Token**, start from the *Edit Cloudflare Workers* template and add **Account → D1 → Edit**. Limit it to your account.
3. Copy the **Account ID** from the Workers & Pages overview.

### 3. GitHub (Settings → Secrets and variables → Actions)
| Kind | Name | Value |
|---|---|---|
| Secret | `CLOUDFLARE_API_TOKEN` | the token from step 2 |
| Secret | `CLOUDFLARE_ACCOUNT_ID` | the account ID |
| Secret | `RESEND_API_KEY` | the Resend key from step 1 |
| Variable | `MAIL_FROM` | `Plyntiq <signin@mail.your-domain.com>`, on the verified domain |
| Variable (optional) | `APP_ORIGIN` | only for a custom domain, e.g. `https://app.your-domain.com` |

The session-signing secret (`BETTER_AUTH_SECRET`) is generated on the first deploy and kept by Cloudflare; later deploys don't change it.

## Deploying
**Actions → Deploy → Run workflow** (`.github/workflows/deploy.yml`). It tests, builds the web app, creates the D1 database on the first run (`scripts/prepare-deploy.mjs`), applies migrations, deploys with production settings (`ENVIRONMENT=production`, `APP_ORIGIN` and `BETTER_AUTH_URL` set to the app's address) and checks `/api/health`. The address is `https://plyntiq.<your-subdomain>.workers.dev` unless `APP_ORIGIN` is set.

Free plan limits to keep in mind: 100,000 requests a day and 10 ms of CPU per request (waiting on the database doesn't count); Resend's free plan sends 3,000 emails a month, 100 a day. If Cloudflare reports CPU-limit errors, upgrading to Workers Paid fixes it with no code change.

## Local development
`npm run dev` runs the API (`wrangler dev`) and the web app. Without `RESEND_API_KEY`, sign-in links are printed in the Wrangler console instead of emailed.

## Demo site (GitHub Pages)

A clickable demo of the web app runs entirely in the browser on sample data (`apps/web/demo/`: an in-browser stand-in for the API, stored in the visitor's `localStorage`, nothing sent to a server). It is published to GitHub Pages by `.github/workflows/demo-pages.yml` on every push to `main` that touches the web app or shared packages, or by hand from the Actions tab.

One-time setup in the repository: **Settings → Pages → Build and deployment → Source: GitHub Actions**. The site is then at `https://bdyiga.github.io/plyntiq_fitness/`.

Build it locally with `npm run build:demo --workspace @plyntiq/web` (output in `apps/web/dist-demo/`).
