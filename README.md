# FF Commish

A web app for writing and sharing weekly fantasy football power rankings, synced with Sleeper.

## What it does

- Pulls your leagues from Sleeper automatically when you enter your username
- **Power Rankings:** write weekly rankings with commentary; share a read-only view with leaguemates. Viewers can browse past weeks using the week tabs. Commissioners get a ⋮ menu to edit, delete, or add weeks and import from a spreadsheet.
- **Survivor:** auto-computes weekly eliminations from Sleeper matchup data — each week the lowest-scoring remaining team is knocked out. Shows the current at-risk team (live danger card), the next closest, the eliminated list, and remaining teams. Once one team outlasts all others, a winner card is shown. Handles pre-season (no games played yet) by listing all teams as remaining.
- **Writer's Notes:** a collapsible reference panel on the edit page showing top/bottom starters, top bench player, and injury flags per team to help write weekly blurbs.

## Modes

**Viewer mode** — the default. Anyone with the link can view rankings and the survivor pool.

**Commissioner mode** — no password needed. Enter your Sleeper username on the home page; if you are the owner of a league on Sleeper, commissioner controls unlock automatically for that league.

**Test mode** — uses mock data so you can develop without hitting Sleeper.

## Running locally

```bash
npm install
npm run dev
```

Open http://localhost:3000

## Configuration

Copy `.env.example` to `.env.local`:

| Variable | Description |
|---|---|
| `NEXT_PUBLIC_USE_MOCK_DATA` | `true` = use mock data (no Sleeper needed), `false` = live Sleeper data |
| `SEASON` | Sleeper season year to load (e.g. `2025` for last year's league) |
| `SURVIVOR_FINAL_WEEK` | Last week survivor runs — caps the current week so historical seasons show a completed final state (default: `14`) |

## Test mode

Set `NEXT_PUBLIC_USE_MOCK_DATA=true` in `.env.local`. Enter any username on the home page to load mock data.

## Live mode

Set `NEXT_PUBLIC_USE_MOCK_DATA=false` and enter your Sleeper username on the home page.
