# FF Commish

A web app for writing and sharing weekly fantasy football power rankings, synced with Sleeper.

## What it does

- Pulls your leagues from Sleeper automatically
- Power Rankings: write weekly rankings with commentary; share a read-only view with leaguemates. Viewers can browse past weeks using the week tabs at the top of the rankings page. Commissioners can add new weeks, reorder teams with up/down controls, write descriptions for each team, and publish rankings.
- Survivor: auto-computes weekly eliminations from Sleeper matchup data — each week the lowest-scoring remaining team is knocked out. Shows the current at-risk team (live danger card), the next closest, the eliminated list, and remaining teams. Once one team survives all others, a winner card is shown.
- Writer's Notes: a collapsible reference panel on the commissioner edit page showing top/bottom starters, top bench player, and injury flags per team to assist with writing weekly blurbs

## Modes

**Viewer mode** — the default. Anyone with the link can view rankings and the survivor pool.

**Commissioner mode** — password-protected. Click "Commissioner Login" at the bottom of any page to unlock edit controls for writing rankings.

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
| `COMMISSIONER_PASSWORD` | Password to unlock commissioner mode |
| `SEASON` | Sleeper season year to load (e.g. `2025` for last year's league) |
| `SURVIVOR_FINAL_WEEK` | Last week survivor runs — caps the current week so historical seasons show a completed final state (e.g. `14`) |

## Test mode

Set `NEXT_PUBLIC_USE_MOCK_DATA=true` in `.env.local`. A yellow banner confirms test mode is active. Enter any username on the home page to load mock data.

## Live mode

Set `NEXT_PUBLIC_USE_MOCK_DATA=false` and enter your Sleeper username on the home page.
