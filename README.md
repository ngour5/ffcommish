# FF Commish

A web app for managing and sharing weekly fantasy football power rankings, synced with the Sleeper API.

---

## Tech Stack

| Layer | Tool | Why |
|---|---|---|
| **Framework** | [Next.js 14](https://nextjs.org) (App Router) | React framework with built-in routing and API routes. The `app/` folder is the router — each subfolder is a URL segment, `page.tsx` is the page component, `layout.tsx` wraps it. |
| **Language** | TypeScript | Type safety across the Sleeper API responses and local data. |
| **Styling** | Tailwind CSS | Utility classes directly in JSX — no separate CSS files. Dark theme with green accents. |
| **Data (external)** | [Sleeper API](https://docs.sleeper.com) | Public read-only REST API. No auth required. Provides league info, rosters, matchup scores, player data. |
| **Data (local)** | JSON files in `data/` | Commissioner rankings and descriptions are saved as `data/{leagueId}/week-{n}.json`. Simple, no database needed for local use. |

---

## Running the App

### Prerequisites

- Node.js 18+
- npm

### Install dependencies

```bash
npm install
```

### Start the dev server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

---

## Modes

### Test Mode (mock data, no Sleeper needed)

Uses fake data for a 12-team league called "99k Fantasy Football". No internet required.

In `.env.local`, set:
```
NEXT_PUBLIC_USE_MOCK_DATA=true
```

A yellow "Test Mode" banner appears at the top of the app. Enter any username on the home screen — it will load the mock league.

### Live Mode (real Sleeper data)

Pulls real league data from Sleeper using your username.

In `.env.local`, set:
```
NEXT_PUBLIC_USE_MOCK_DATA=false
```

Enter your actual Sleeper username on the home screen.

### Commissioner Mode vs Viewer Mode

Commissioner mode is not yet implemented as a login flow — it will use a password gate. The password is set in `.env.local`:

```
COMMISSIONER_PASSWORD=commish123
```

**Viewer mode** is the default — anyone with the URL can view rankings. This is the URL you share with leaguemates.

**Commissioner mode** will have additional controls: adding a new week, reordering teams, writing descriptions.

---

## Environment Variables

Copy `.env.example` to `.env.local` and fill in:

| Variable | Description | Example |
|---|---|---|
| `NEXT_PUBLIC_USE_MOCK_DATA` | `true` for test mode, `false` for live Sleeper data | `true` |
| `COMMISSIONER_PASSWORD` | Password to access commissioner mode | `commish123` |

---

## Project Structure

```
ffcommish/
├── app/                        # Next.js App Router pages
│   ├── layout.tsx              # Root layout (dark theme wrapper)
│   ├── page.tsx                # Home: Sleeper username search / league list
│   ├── api/
│   │   └── leagues/route.ts    # API: fetch leagues for a username
│   └── league/[leagueId]/
│       ├── page.tsx            # League home (Power Rankings / Survivor cards)
│       ├── rankings/page.tsx   # Power Rankings page (stub)
│       └── survivor/page.tsx   # Survivor page (stub)
├── lib/
│   ├── sleeper.ts              # Sleeper API client functions
│   ├── mock-data.ts            # Mock league, users, rosters, matchups
│   └── local-storage.ts       # Read/write rankings JSON files (server-only)
├── data/                       # Auto-created; stores commissioner rankings
│   └── {leagueId}/
│       └── week-{n}.json
├── .env.local                  # Your local config (not committed)
└── .env.example                # Template for env vars
```

---

## Planned Features (upcoming PRs)

- **PR 2** — League selection with real Sleeper data + commissioner auth gate
- **PR 3** — Power Rankings viewer: week tabs, team cards with scores/records/descriptions
- **PR 4** — Power Rankings commissioner: add weeks, reorder teams, write descriptions, save locally
- **PR 5** — Writer's Notes panel: top/bottom performers, bench highlights, injury statuses
- **PR 6** — Survivor page: auto-updates weekly, knocked-out teams, winner display
