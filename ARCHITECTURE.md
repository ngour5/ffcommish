# Architecture

## Stack

| Layer | Tool | Notes |
|---|---|---|
| Framework | Next.js 14 (App Router) | Folder = route, `page.tsx` = page, `layout.tsx` = wrapper |
| Language | TypeScript | Shared types across Sleeper API responses and local storage |
| Styling | Tailwind CSS | Utility classes in JSX, dark theme, green accents |
| External data | Sleeper API | Public read-only REST API at `https://api.sleeper.app/v1` |
| Local storage | JSON files | Commissioner rankings saved to `data/{leagueId}/week-{n}.json` |
| Auth | HTTP-only cookie | `commissioner_session` cookie set server-side; checked via `lib/auth.ts` |

## Auth flow

1. User clicks "Commissioner Login" trigger in footer
2. `CommissionerLogin` modal POSTs password to `POST /api/auth`
3. Server compares against `COMMISSIONER_PASSWORD` env var
4. On match: sets `commissioner_session=1` HTTP-only cookie (7-day TTL)
5. `router.refresh()` causes server components to re-render; `isCommissioner()` now returns true
6. Commissioner controls appear without a page reload

`DELETE /api/auth` clears the cookie. `lib/auth.ts` is the single source of truth for checking commissioner status in server components.

## Data flow

```
Sleeper API
    │
    ├── lib/sleeper.ts (typed fetch wrappers)
    │       │
    │       └── app/api/leagues/route.ts (search + list)
    │
    └── (future) matchup scores, rosters, player stats

Local JSON files (data/)
    │
    ├── lib/local-storage.ts (server-only read/write)
    │
    └── lib/rankings.ts (assembles TeamRankingEntry[] by joining local JSON
                         rankings with Sleeper roster/user/matchup data)
```

## Mock data

`lib/mock-data.ts` exports a full 12-team league fixture. `USE_MOCK_DATA` is a `NEXT_PUBLIC_` env var so it's readable in client components without an API call. When true, client components short-circuit to mock data directly; API routes also return mock data.

## Project structure

```
app/
  layout.tsx                    # Root layout: header + footer with auth controls
  page.tsx                      # Home: Sleeper username search, league list
  api/
    auth/route.ts               # POST = set commissioner cookie, DELETE = clear
    leagues/route.ts            # GET leagues for a Sleeper username
    rankings/route.ts           # POST = save rankings for a week (commissioner only)
  league/[leagueId]/
    page.tsx                    # League hub (Power Rankings / Survivor)
    rankings/page.tsx           # Power Rankings viewer; shows + New Week button for commissioners
    rankings/edit/page.tsx      # Commissioner editor: pre-populates from prior week, auth-guards server-side
    survivor/page.tsx           # Survivor (stub → PR 6)

components/
  CommissionerLogin.tsx         # Password modal (client)
  CommissionerBadge.tsx         # "Commissioner mode" pill + logout (client)
  rankings/
    WeekTabs.tsx                # Horizontal pill tabs for selecting a ranked week (client); shows Edit link for commissioners
    TeamCard.tsx                # Single team row: rank, owner, record, score, delta, description
    RankingsEditor.tsx          # Commissioner drag-free editor: up/down reorder, descriptions, publish (client)
    WritersNotes.tsx            # Collapsible reference panel: top/bottom starters, bench, injuries per team (client)

lib/
  sleeper.ts                    # Sleeper API client
  mock-data.ts                  # Test fixtures
  local-storage.ts              # fs-based ranking storage (server-only)
  auth.ts                       # isCommissioner() server helper
  rankings.ts                   # buildRankingEntries(): joins local ranking JSON with
                                #   Sleeper rosters/users/matchups into TeamRankingEntry[]
  survivor.ts                   # computeSurvivorState(): derives full survivor pool state
                                #   from historical matchup data with no manual input — fetches
                                #   completed weeks sequentially, eliminates the lowest-scoring
                                #   remaining team each week, and identifies the live danger team
  writers-notes.ts              # buildWritersNotes(): computes per-team top/bottom starters,
                                #   top bench, and injury flags from matchup + player data

data/                           # Auto-created; gitignored ranking JSON files
```
