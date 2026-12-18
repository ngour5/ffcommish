# FF Commish

A web app for writing and sharing weekly fantasy football power rankings, synced with Sleeper.

## What it does

- Paste a Sleeper league ID on the home page to add it to your list. Recent leagues persist in a browser cookie, so they stick around across visits — no sign-in required.
- Sign in with Google and link a Sleeper username on `/account` to get the commissioner badge (and edit access) on leagues where you're the owner.
- **Power Rankings** — write weekly rankings with commentary and share a read-only, public link with leaguemates. Each team card shows its rank movement and current win/loss streak. Team names and owners always reflect what Sleeper has now, so renaming a team in Sleeper updates it everywhere — including past weeks — rather than leaving the old name frozen in each week's writeup. Viewers can browse past weeks via the week tabs; commissioners get a ⋮ menu to edit, delete, add weeks, and import from a spreadsheet.
- **Team Home** — click a team name in the rankings to see the owner, league, a per-season year nav, and a chart of that team's rank per week.
- **Survivor** — auto-computes weekly eliminations from Sleeper matchup data. Each week the lowest-scoring remaining team is knocked out; eliminations only lock in once Sleeper marks the week finalized (typically Tuesday morning), so mid-week the page shows "awaiting scores".
- **Season Graph** — replays the regular season week by week. One chart shows every team's line for standings (playoff seed, with division leaders seeded first as Sleeper does), wins against the playoff bubble, or points (vs the league average, total, weekly against the median, and points against). Play or scrub through the weeks, hover a week to line everyone up, and click or shift-click teams to pin and compare them. A team spotlight below shows the pinned team's record, seed, points rank, all-play record, luck, best week, next opponent, and a bar for every game. Signed-in owners start on their own team.
- **ESPN history** — a league that moved to Sleeper from ESPN can bring its ESPN seasons along. The commissioner opens the **Link other leagues** tile on the league page, enters the ESPN league ID, then picks the seasons and matches each ESPN owner to their Sleeper account (name matches are pre-filled). From then on the Record Book, Owner Hub, Rivalries, player pages and the per-season pages (Season Graph, Survivor) treat the ESPN seasons as earlier years of the same league, so career stats combine both. ESPN seasons show an "ESPN" tag in the year selector.
- **Writer's Notes** — collapsible reference panel on the edit page: the week's opponent (record and final score), next week's opponent with their record and a projected score, top/bottom starters, top bench player, injury flags, and which rostered players were on a bye that week or are on a bye the following week (a player who was in the lineup on his bye is called out in amber). Projections sum per-player Sleeper projections for each team's currently-set starters, scored with the league's own scoring settings; if the projection feed is unavailable the panel falls back to season scoring averages and labels them `avg` instead of `proj`.

## Access model

- **Anonymous** — can add any league by ID on the home page and view its `/league/{leagueId}/rankings`. Recent leagues live in a `recent_leagues` cookie.
- **Signed-in** — same home page, but leagues where their linked Sleeper user is the owner get a "Commissioner" badge. Sleeper username is linked at `/account`.
- **Commissioner** — a signed-in user whose linked Sleeper user is `is_owner === true` in a given league. Only they can edit / import / delete rankings for that league.

## Running locally

### Prerequisites

- **Node.js 20+** and npm
- A **Postgres database** — the project is built for [Neon](https://neon.tech) (free tier is fine), but any Postgres 14+ works
- A **Google OAuth 2.0 client** for sign-in (see setup below)

### 1. Install

```bash
git clone https://github.com/ngour5/ffcommish.git
cd ffcommish
npm install
```

### 2. Create a Google OAuth client

1. In [Google Cloud Console](https://console.cloud.google.com/apis/credentials), create a new **OAuth 2.0 Client ID** of type "Web application".
2. Add authorized redirect URI: `http://localhost:3000/api/auth/callback/google`
3. Copy the client ID and secret for the next step.

### 3. Configure environment variables

```bash
cp .env.example .env.local
```

Fill in `.env.local`:

| Variable | How to get it |
|---|---|
| `DATABASE_URL` | Neon's **pooled** connection string (used at runtime) |
| `DATABASE_URL_UNPOOLED` | Neon's **direct** connection string (used by Prisma migrations) |
| `AUTH_SECRET` | Run `openssl rand -base64 32` |
| `AUTH_GOOGLE_ID` | From step 2 |
| `AUTH_GOOGLE_SECRET` | From step 2 |
| `ESPN_S2`, `ESPN_SWID` | Optional. Only for linking a **private** ESPN league (and ESPN seasons before 2019, which ESPN only serves to signed-in members). Sign in at espn.com as a league member and copy the `espn_s2` and `SWID` cookies from the browser's dev tools (keep `SWID`'s braces). These are a full ESPN login, so treat them like a password. |
| `ESPN_ALLOWED_LEAGUE_IDS` | Required with the cookies. Comma-separated ESPN league IDs the cookies may be used for. Any commissioner can look up any ESPN league ID, so without this list they could pull in other private leagues that ESPN account belongs to. |

If you're on the Vercel project already, `vercel env pull .env.local` fills the Postgres and Google vars in one shot.

### 4. Create the database tables

```bash
npx dotenv -e .env.local -- prisma db push
```

This syncs `prisma/schema.prisma` to the database at `DATABASE_URL_UNPOOLED`, creating the `User`, `Account`, `Session`, `VerificationToken`, `LeagueRanking`, and `EspnLeagueLink` tables. On an existing database it only adds what's missing, and it stops instead of dropping data.

Don't use `npm run db:migrate` (`prisma migrate dev`) on an existing database: the repo has no committed migrations, so Prisma sees drift and offers to reset the database, which deletes all its data.

### 5. Start the dev server

```bash
npm run dev
```

Open http://localhost:3000. Paste a Sleeper league ID (public — anyone's works) to try things out. Sign in with Google and link your Sleeper username on `/account` to see the commissioner controls on leagues you own.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Start the Next.js dev server |
| `npm run build` | Run `prisma generate` and build for production |
| `npm run start` | Serve the production build |
| `npm run lint` | Run ESLint |
| `npm run db:migrate` | `prisma migrate dev` against `.env.local`. Fresh databases only; use `prisma db push` on an existing one (see step 4) |
| `npm run db:studio` | Open Prisma Studio to inspect the database |

## Project layout

See [ARCHITECTURE.md](ARCHITECTURE.md) for the stack, data flow, routes, and identity model.

## Deploying

Deployed on Vercel with Neon (Postgres) attached via the Vercel integration. Before shipping, add the production redirect URI (`https://<your-domain>/api/auth/callback/google`) to the Google OAuth client.
