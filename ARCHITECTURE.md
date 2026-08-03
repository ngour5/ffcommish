# Architecture

## Stack

| Layer | Tool | Notes |
|---|---|---|
| Framework | Next.js (App Router) | Folder = route, `page.tsx` = page, `layout.tsx` = wrapper |
| Language | TypeScript | Shared types across Sleeper API responses and local storage |
| Styling | Tailwind CSS | Utility classes in JSX, dark theme, green accents |
| External data | Sleeper API | Public read-only REST API at `https://api.sleeper.app/v1` |
| Local storage | JSON files | Commissioner rankings saved to `data/{leagueId}/week-{n}.json` |
| Auth | HTTP-only cookie | `sleeper_user_id` cookie set when user looks up their leagues; commissioner status derived from Sleeper's `is_owner` field per league |

## Auth flow

1. User enters their Sleeper username on the home page
2. `GET /api/leagues` resolves the username to a Sleeper user ID, sets a `sleeper_user_id` HTTP-only cookie (7-day TTL), and returns leagues with an `isCommissioner` flag
3. `isLeagueCommissioner(leagueId)` in `lib/auth.ts` reads the cookie and checks if that user ID has `is_owner === true` in the given league via the Sleeper API
4. Commissioner controls appear server-side — no separate password or login modal

There is no `/api/auth` route. Commissioner identity is entirely derived from Sleeper's league ownership data.

## Data flow

```
Sleeper API
    │
    ├── lib/sleeper.ts (typed fetch wrappers)
    │       │
    │       ├── app/api/leagues/route.ts (username → leagues list + sets sleeper_user_id cookie)
    │       │
    │       └── lib/survivor.ts, lib/rankings.ts, lib/writers-notes.ts
    │           (called directly from server components)

Local JSON files (data/{leagueId}/week-{n}.json)
    │
    ├── lib/local-storage.ts (server-only read/write/delete)
    │
    └── lib/rankings.ts (assembles TeamRankingEntry[] by joining local JSON
                         rankings with Sleeper roster/user/matchup data)
```

## Project structure

```
app/
  layout.tsx                         # Root layout: header only (no footer auth controls)
  page.tsx                           # Home: Sleeper username search + league list (client component)
  api/
    leagues/route.ts                 # GET leagues for a Sleeper username; sets sleeper_user_id cookie
    rankings/route.ts                # POST = save/publish week (commissioner only)
                                     # DELETE = delete a week (commissioner only)
    rankings/import/route.ts         # POST = bulk import from .xlsx or .csv (commissioner only)
  league/[leagueId]/
    page.tsx                         # League hub: links to Power Rankings and Survivor
    rankings/page.tsx                # Power Rankings viewer + edit mode (?mode=edit); commissioner
                                     #   controls via ⋮ dropdown (CommissionerMenu)
    rankings/edit/page.tsx           # Redirect shim → rankings?mode=edit (backwards compat)
    rankings/import/page.tsx         # Sheet import page (commissioner only; redirects others)
    survivor/page.tsx                # Survivor pool: auto-computed from Sleeper matchup data

components/
  rankings/
    CommissionerMenu.tsx             # ⋮ dropdown: Edit Week, Delete Week, + New Week, Import (client)
    WeekTabs.tsx                     # Horizontal pill tabs for selecting a ranked week
    TeamCard.tsx                     # Single team row: rank, owner, record, score, delta, description
    RankingsEditor.tsx               # Commissioner editor: up/down reorder, descriptions, publish (client)
    WritersNotes.tsx                 # Collapsible reference panel: top/bottom starters, bench,
                                     #   injuries per team (client)
    SheetImporter.tsx                # File upload UI for .xlsx / .csv import (client)

lib/
  sleeper.ts                         # Sleeper API client (typed fetch wrappers)
  mock-data.ts                       # Test fixtures (12-team league)
  local-storage.ts                   # fs-based ranking storage: getRankings, saveRankings,
                                     #   deleteRankings, getAllRankedWeeks (server-only)
  auth.ts                            # getSleeperUserId() + isLeagueCommissioner() server helpers
  config.ts                          # SURVIVOR_FINAL_WEEK, SEASON env var parsing
  rankings.ts                        # buildRankingEntries(): joins local ranking JSON with
                                     #   Sleeper rosters/users/matchups into TeamRankingEntry[]
  survivor.ts                        # computeSurvivorState(): derives full survivor pool state
                                     #   from historical matchup data — eliminates lowest-scoring
                                     #   remaining team each week; handles pre-season (week 0),
                                     #   in-progress seasons, and completed past seasons
  writers-notes.ts                   # buildWritersNotes(): computes per-team top/bottom starters,
                                     #   top bench, and injury flags from matchup + player data

data/                                # Auto-created; gitignored ranking JSON files
```

## Mock data

`lib/mock-data.ts` exports a full 12-team league fixture. `USE_MOCK_DATA` is a `NEXT_PUBLIC_` env var so it's readable in client components without an API call. When true, all API routes and server helpers short-circuit to mock data. The mock commissioner ID is set as the `sleeper_user_id` cookie automatically.

## Survivor edge cases

`computeSurvivorState` handles three distinct season states:

| State | Detection | Behaviour |
|---|---|---|
| Pre-season | `display_week === 0` and not a past season | Returns all teams as remaining, no eliminations, no winner |
| In-progress | `display_week >= 1` and current season | Eliminates through `display_week - 1` (weeks Sleeper has marked finalized). Current week always renders as "awaiting scores" until `display_week` advances past it (typically Tuesday morning) |
| Past season / complete | `leagueSeason < nflState.season` or `remaining.size === 1` | Sets `isComplete: true`, declares winner |
