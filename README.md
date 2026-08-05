# FF Commish

A web app for writing and sharing weekly fantasy football power rankings, synced with Sleeper.

## What it does

- Sign in with Google, link your Sleeper username once, and land on a dashboard of your leagues on every return visit.
- **Power Rankings** — write weekly rankings with commentary and share a read-only, public link with leaguemates. Viewers can browse past weeks via the week tabs; commissioners get a ⋮ menu to edit, delete, add weeks, and import from a spreadsheet.
- **Survivor** — auto-computes weekly eliminations from Sleeper matchup data. Each week the lowest-scoring remaining team is knocked out; eliminations only lock in once Sleeper marks the week finalized (typically Tuesday morning), so mid-week the page shows "awaiting scores".
- **Writer's Notes** — collapsible reference panel on the edit page: top/bottom starters, top bench player, and injury flags per team.

## Access model

- **Anonymous** — can view any `/league/{leagueId}/rankings` page shared with them. No sign-in required.
- **Signed-in** — gets a personal dashboard at `/` with their linked Sleeper leagues. Can update their Sleeper username at `/account`.
- **Commissioner** — a signed-in user whose linked Sleeper user is `is_owner === true` in a given league. Only they can edit / import / delete rankings for that league.

## Running locally

```bash
npm install
cp .env.example .env.local            # fill in the values below
npm run db:migrate                    # apply Prisma migrations to Neon
npm run dev
```

Open http://localhost:3000

## Configuration

| Variable | Description |
|---|---|
| `DATABASE_URL` | Neon pooled connection string (used at runtime) |
| `DATABASE_URL_UNPOOLED` | Neon direct connection (used by Prisma migrations) |
| `AUTH_SECRET` | `openssl rand -base64 32` — signs Auth.js sessions |
| `AUTH_GOOGLE_ID` / `AUTH_GOOGLE_SECRET` | Google OAuth client credentials |
| `SEASON` | Sleeper season year to load (e.g. `2025`) |
| `SURVIVOR_FINAL_WEEK` | Last week survivor runs — caps the current week so historical seasons finalize (default: `14`) |

The fastest way to populate the Postgres and Google vars is `vercel env pull .env.local` after linking the project.

## Deploying

Deployed on Vercel with Neon (Postgres) attached via the Vercel integration. Make sure the Google OAuth client has the production redirect URI (`https://<your-domain>/api/auth/callback/google`) registered before shipping.
