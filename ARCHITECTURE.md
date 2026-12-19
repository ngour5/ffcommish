# Architecture

## Stack

| Layer | Tool | Notes |
|---|---|---|
| Framework | Next.js (App Router) | Folder = route, `page.tsx` = page, `layout.tsx` = wrapper |
| Language | TypeScript | Shared types across Sleeper API responses and Prisma models |
| Styling | Tailwind CSS | Utility classes in JSX, dark theme, green accents |
| External data | Sleeper API | Public read-only REST at `https://api.sleeper.app/v1`, plus one **undocumented** projections endpoint (see below) |
| External data | ESPN fantasy API | ⚠️ **Undocumented** `lm-api-reads.fantasy.espn.com/apis/v3`, for a league's older ESPN seasons (see "ESPN history" below) |
| Persistence | Postgres (Neon) via Prisma | Users, Auth.js sessions/accounts, `LeagueRanking`, `EspnLeagueLink` and `EspnSeasonSnapshot` rows |
| Auth | Auth.js v5 + Google OAuth | Database-strategy sessions; Prisma adapter |
| Hosting | Vercel | Neon attached via the Vercel integration |

## Identity model

Two IDs live on a signed-in user:

- **`User.id`** — Auth.js's internal user id, used as the `authorId` foreign key on `LeagueRanking`.
- **`User.sleeperUserId`** — the Sleeper user id linked to the account. Used to check `is_owner` for the commissioner permission (badge + write access).

`session.user` is enriched in `lib/auth-config.ts` so server components can read `id`, `sleeperUsername`, and `sleeperUserId` off the session without extra DB round-trips.

The home page is league-ID-driven, not user-driven: recent league IDs are kept in a `recent_leagues` cookie (JSON array, 1-year max-age, capped at 20) via `lib/recent-leagues.ts`. On each render the server fetches each league from Sleeper and, if a Sleeper account is linked, computes `isCommissioner` per league. There is no server-side persistence of the user's league list.

## Auth flow

1. User clicks **Sign in with Google** in the header (`components/UserMenu.tsx`). Auth.js handles the OAuth handshake and writes `User`/`Account`/`Session` rows.
2. `/account` prompts for a Sleeper username. `POST /api/user/sleeper-username` resolves it via `getUser(username)` and persists `sleeperUsername` + `sleeperUserId`.
3. `isLeagueCommissioner(leagueId)` (`lib/auth.ts`) reads `sleeperUserId` from `auth()` and checks that Sleeper's `getLeagueUsers(leagueId)` includes a matching entry with `is_owner === true`.
4. `/league/{id}/rankings/edit` and `/league/{id}/rankings/import` redirect non-commissioners to `/`. `POST/DELETE /api/rankings` and `/api/rankings/import` return **401** when unsigned and **403** when signed-in but not a commissioner.

Anonymous visitors can add and view any league by ID — sharing is public by URL, not gated.

## Data flow

```
Sleeper API
    │
    └── lib/sleeper.ts (typed fetch wrappers)
            │
            ├── app/api/user/sleeper-username/route.ts (resolve + persist)
            ├── app/actions/recent-leagues.ts        (server actions to add/remove league IDs from cookie)
            ├── lib/leagues.ts                       (getLeagueWithFlag / getLeaguesByIds)
            └── lib/rankings.ts, survivor.ts, writers-notes.ts, streaks.ts
                (called directly from server components)

Postgres (Neon) via Prisma
    │
    ├── lib/db.ts                                    (PrismaClient singleton)
    ├── lib/auth-config.ts                           (User/Account/Session tables via PrismaAdapter)
    └── lib/rankings-store.ts                        (LeagueRanking read/write/delete/list)
            │
            └── lib/rankings.ts                      (reads stored teams into TeamRankingEntry[];
                                                      DB is the source of truth for rank/record/score in
                                                      view mode; the streak is layered on from Sleeper)
```

## Project structure

```
app/
  layout.tsx                         # Root layout + <UserMenu> in header
  page.tsx                           # League-ID entry + list of recent leagues from cookie
  account/page.tsx                   # Link/change the Sleeper username on the current account
  actions/recent-leagues.ts          # 'use server' add/remove for the recent_leagues cookie
  api/
    auth/[...nextauth]/route.ts      # Auth.js v5 handlers (Google)
    user/sleeper-username/route.ts   # POST to explicitly set/change the linked Sleeper username
    rankings/route.ts                # POST = save/publish week, DELETE = remove week (auth + commissioner)
    rankings/import/route.ts         # POST = bulk import .xlsx / .csv (auth + commissioner)
  league/[leagueId]/
    page.tsx                         # League hub: links to Power Rankings, Survivor and Season Graph
    rankings/page.tsx                # Public rankings viewer + commissioner edit mode (?mode=edit)
    rankings/edit/page.tsx           # Redirect shim → rankings?mode=edit (commissioner-gated)
    rankings/import/page.tsx         # Sheet import page (commissioner-gated)
    owner/[rosterId]/page.tsx        # Owner page: owner icon+name, horizontal league selector
                                     #   (from recent_leagues cookie), Power Rankings accordion
                                     #   with year nav + interactive rank-over-season chart
    survivor/page.tsx                # Survivor pool: auto-computed from Sleeper matchups
    link/page.tsx                    # Commissioner-only "Link other leagues" hub (league-page tile):
                                     #   step 1 takes an ESPN league ID, or edits/removes the link
    link/espn/[espnLeagueId]/page.tsx  # Step 2: pick ESPN seasons + map ESPN owners to Sleeper users
                                     #   (server actions in app/actions/espn-link.ts)
    season-graph/page.tsx            # Season Graph: week-by-week standings/wins/points race chart
                                     #   + team spotlight (components/season/*, client-side)

components/
  UserMenu.tsx                       # "Sign in with Google" / avatar dropdown with "Sign out"
  HomeSearch.tsx                     # Client form that POSTs a league ID into the recent_leagues cookie
  RemoveLeagueButton.tsx             # Client button that removes a league ID from the cookie
  LeagueCard.tsx                     # League tile used on the home dashboard and search results
  league/EspnPasteForm.tsx           # Client box for a pasted private ESPN season; trims it before upload
  rankings/
    CommissionerMenu.tsx             # ⋮ dropdown: Edit Week, Delete Week, + New Week, Import
    WeekTabs.tsx                     # Horizontal pill tabs for selecting a ranked week
    TeamCard.tsx                     # Team row: rank, team name, owners (each linked separately; "&"-joined for co-owned teams), record + win/loss streak, score, delta, description
    RankingsEditor.tsx               # Reorder, edit descriptions, save draft/publish; shows the same
                                     #   win/loss streak badge as TeamCard (passed in separately from the
                                     #   editable team list, so a restored offline draft can't carry a stale one)
    StreakBadge.tsx                  # W3 / L2 badge shared by TeamCard and RankingsEditor
    useOfflineDraft.ts               # Local-first save: mirrors edits to localStorage, queues a
                                     #   save that could not reach the server, replays it on reconnect
    WritersNotes.tsx                 # Collapsible reference panel
    SheetImporter.tsx                # File upload UI for .xlsx / .csv import
  team/
    RankingChart.tsx                 # Client SVG line chart of rank per week with hover tooltip
                                     #   (team name, record, score for the hovered week)
    PlayerHistoryChart.tsx           # Client bar-chart viz for the Favorite Players section:
                                     #   top NFL players by draft + pickup count, filter tabs,
                                     #   per-segment hover tooltip listing years (with week #s
                                     #   in brackets when a player was added multiple times/year)

lib/
  sleeper.ts                         # Sleeper API client (typed fetch wrappers); routes virtual ESPN
                                     #   league IDs to lib/espn.ts and extends getLeagueChain into them
  espn.ts                            # ⚠️ UNDOCUMENTED ESPN API client + converters to Sleeper shapes
  espn-id.ts                         # Virtual ESPN league IDs (`espn-<id>-<season>`); dependency-free
  espn-links.ts                      # Prisma-backed EspnLeagueLink + pasted-season lookups (memoized 30s,
                                     #   cleared on write)
  espn-snapshot.ts                   # Pasted private ESPN seasons: paste URL, trim + parse (client-safe)
  sleeper-projections.ts             # ⚠️ UNDOCUMENTED endpoint: api.sleeper.app/projections/nfl/{season}/{week}
                                     #   (NOT under /v1). getWeeklyProjections() scores projected stat lines
                                     #   with the league's own scoring_settings, so custom scoring works;
                                     #   degrades to an empty map instead of throwing — callers must fall back
  nfl-schedule.ts                    # ⚠️ UNDOCUMENTED endpoint: api.sleeper.app/schedule/nfl/regular/{season}
                                     #   (NOT under /v1; returns the whole season, the ?week param is ignored).
                                     #   getSeasonSchedule() + byeTeams(): Sleeper has no bye field anywhere, so a
                                     #   bye is inferred as "no game that week"; degrades to no byes, never throws
  db.ts                              # PrismaClient singleton (dev hot-reload safe)
  auth-config.ts                     # Auth.js config (Google provider, PrismaAdapter, session callback)
  auth.ts                            # isLeagueCommissioner() using session.sleeperUserId
  leagues.ts                         # getLeagueWithFlag / getLeaguesByIds — fetch by league ID + commissioner flag
  recent-leagues.ts                  # read/write the recent_leagues cookie (server-only)
  rankings-store.ts                  # Prisma-backed LeagueRanking CRUD
  offline-draft.ts                   # localStorage layer for in-progress rankings drafts, keyed by
                                     #   (leagueId, week); records a `pending` save awaiting reconnect
  rankings.ts                        # buildRankingEntries(): LeagueRanking snapshot + current win/loss streak;
                                     #   team names/owners re-resolved from Sleeper, not read from the snapshot
  team-identity.ts                   # teamIdentities(): rosterId → current team name + owners, live from
                                     #   Sleeper. Saved rankings store the name as of the week they were
                                     #   written, so display always prefers this; the stored copy is the
                                     #   fallback for synthetic roster IDs (spreadsheet imports)
  streaks.ts                         # buildStreaks(): trailing W/L run per roster through a week (a tie ends a streak)
  matchups.ts                        # matchupPairs() / getMatchupsThroughWeek() — shared weekly matchup pairing
  survivor.ts                        # computeSurvivorState()
  season-graph.ts                    # buildSeasonGraph(): Sleeper rosters + matchups → compact score/opponent grid
  season-graph-stats.ts              # deriveSeasonStats(): records, seeds, all-play, etc. per week. Pure and
                                     #   client-safe (no fetch imports) so the chart derives series in the browser
  writers-notes.ts                   # buildWritersNotes(): per-team matchup, starter/bench/injury summary (edit mode only)
                                     #   records + scoring averages tallied from weeks 1..W; next week's
                                     #   projection sums per-player projections over the currently-set starters
                                     #   (Sleeper echoes today's lineup for every future week), falling back to
                                     #   points-per-game when the projection feed is unavailable; also lists
                                     #   rostered players on bye that week and the next (starters first)
  player-history.ts                  # buildPlayerHistory(): aggregates drafted + picked-up NFL
                                     #   players for an owner across the league chain (Sleeper drafts
                                     #   + weekly transactions)

prisma/
  schema.prisma                      # User, Account, Session, VerificationToken, LeagueRanking
  migrations/                        # Generated migration history
```

## Data model

`prisma/schema.prisma` — key models:

- **`User`** — email, name, image, `sleeperUsername`, `sleeperUserId`, standard `createdAt`/`updatedAt`. Auth.js requires `emailVerified DateTime?`.
- **`Account`** / **`Session`** / **`VerificationToken`** — Auth.js adapter tables.
- **`EspnSeasonSnapshot`** — one pasted ESPN season: `espnLeagueId`, `season` (unique together), `data: Json` (trimmed by `lib/espn-snapshot.ts`), `authorId` FK to `User`.
- **`EspnLeagueLink`** — `sleeperLeagueId` (unique; the first Sleeper season's league ID), `espnLeagueId` (unique: an ESPN league belongs to one Sleeper league, so its virtual IDs resolve to one link), `seasons: Int[]`, `ownerMap: Json` (ESPN member GUID → Sleeper user ID of someone in the Sleeper league, or `espn:<GUID>` for "same person as" another ESPN member, for someone with two ESPN accounts), `authorId` FK to `User`.
- **`LeagueRanking`** — `{ leagueId, week }` unique; `data: Json` stores `{ teams, isDraft }`; `authorId` FK to `User`. Indexed on `leagueId` for `getAllRankedWeeks`. Each team carries `owners: string[]` (co-owned teams from a sheet import — e.g. an owner cell `"Alice & Bob"` — are stored as `["Alice", "Bob"]`); older rows with a single `ownerName` string are normalized on read.

`lib/rankings-store.ts` upserts on `(leagueId, week)` and always attributes the row to the current session's `User.id`.

## Offline rankings drafts

The editor is local-first. `lib/offline-draft.ts` keeps one `localStorage` record per `(leagueId, week)` — the editor's teams, a `savedAt` stamp, the server `updatedAt` the session started from, and a `pending` save the user asked for that has not reached the server yet. `components/rankings/useOfflineDraft.ts` drives it:

- Every edit is mirrored to the device (400ms debounce), so work survives a dropped connection or a closed tab.
- **Save draft** / **Publish** write locally first, then POST. A network failure keeps the save queued and tells the user; a **server rejection** (401/403/bad payload) clears the queue instead of retrying forever, but keeps the local copy.
- A queued save is replayed on the window `online` event and on next mount of the editor.
- On mount, a local copy newer than the server's is restored automatically (with a dismissible notice and a "use saved version" escape). If the server row is *newer* than the local copy — saved from another device — nothing is overwritten silently; the user picks which one wins.

The page itself still needs a connection to load — there is no service worker, so this covers "online when the page loaded, offline while writing", not a cold offline start.

## Survivor edge cases

`computeSurvivorState` handles three season states:

| State | Detection | Behaviour |
|---|---|---|
| Pre-season | `display_week === 0` and not a past season | All teams remaining, no eliminations, no winner |
| In-progress | `display_week >= 1` and current season | Eliminates through `display_week - 1`. Current week renders as "awaiting scores" until `display_week` advances (typically Tuesday morning) |
| Past season / complete | `leagueSeason < nflState.season` or `remaining.size === 1` | Sets `isComplete: true`, declares winner |

## ESPN history

A league that played on ESPN before Sleeper can attach those seasons. Rather than give every feature a second data model, each linked ESPN season is served **in Sleeper's shapes** under a virtual league ID, `espn-<espnLeagueId>-<season>`:

- `lib/sleeper.ts` checks every league/draft ID (`isEspnLeagueId`) and hands ESPN ones to `lib/espn.ts`, which answers with `League`, `Roster[]`, `LeagueUser[]`, `Matchup[]`, a winners bracket, drafts, picks and transactions.
- Each Sleeper league links its own ESPN league, so different Sleeper leagues can link different ESPN leagues. Public leagues are read live; private ones are pasted by their own commissioner (below), so the server never holds an ESPN login.
- All of this runs on the server: pages fetch and compute there and hand finished data to client components, which only import types. ESPN data reaches every page the same way Sleeper data does.
- `getLeagueChain` walks Sleeper's `previous_league_id` as before. When it reaches the first Sleeper season, it looks up an `EspnLeagueLink` for the chain and continues into the newest linked ESPN season. Each ESPN season's `previous_league_id` points at the next-older linked season. So everything built on the chain (records, rivalries, owners, player pages, the year selector) gets the combined history without changes. If ESPN refuses a season, the chain stops there instead of failing the page.

Mapping notes:

| Sleeper concept | From ESPN |
|---|---|
| owner / user ID | `ownerMap[memberId]` (the commissioner's matching, following `espn:<guid>` "same person as" entries), else `espn-<guid>`; one person's two accounts on a team count once |
| owner name + avatar | a matched owner's Sleeper profile (`getUser` by user ID, cached 1h), so they read the same in ESPN and Sleeper years; an unmatched owner (or a profile that fails to load) keeps the ESPN username, else "First L." (`shortRealName`). `team_name` is always the ESPN team name |
| roster ID | ESPN team ID |
| week | ESPN scoring period (NFL week). A two-week playoff matchup becomes two weekly games, using `pointsByScoringPeriod`; periods' week lists are sorted, since ESPN doesn't always order them |
| `playoff_week_start` | first week of matchup period `matchupPeriodCount + 1` |
| winners bracket | `WINNERS_BRACKET` games with an opponent; the final round is `p: 1`. The semifinal losers' consolation game in that round is `p: 3` |
| players | box-score entries (`mBoxscore` + `scoringPeriodId`). ESPN IDs are matched to Sleeper IDs by normalised name + position (ties broken by NFL team). Team defenses (IDs -16001..-16034) map to the team abbreviation. An unmatched player stays `espn-p<id>` |
| draft | `mDraftDetail`; one draft per season, whose `draft_id` is the virtual league ID |
| transactions | `mTransactions2` per scoring period; executed free-agent, waiver and trade moves |

Access: public ESPN leagues are read live and need nothing. ESPN answers 401/404 for private leagues, and for most seasons before 2019, unless the request carries a league member's login. The server never holds one. Instead the setup page lists the refused seasons with their API URL (`espnPasteUrl`, views `mTeam`, `mSettings`, `mMatchup`, `mMatchupScore`, `mDraftDetail`); the commissioner opens each in their own signed-in browser, which sends their ESPN cookies itself, and pastes the JSON.

- `lib/espn-snapshot.ts` trims a paste to the fields `lib/espn.ts` reads (about 2 MB down to a few hundred KB). `components/league/EspnPasteForm.tsx` runs it in the browser to keep the upload small, and `pasteEspnSeasonsAction` runs it again on the server, then checks the league ID and that each season is before the first Sleeper season.
- Pasted seasons are stored in `EspnSeasonSnapshot` (unique per ESPN league + season) and deleted with the link. `fetchEspnSeason` uses a pasted season before trying ESPN, and `discoverEspnSeasons` returns the seasons that loaded plus `needsPaste`: the latest season's (or a paste's) `previousSeasons` that ESPN refused. A fully private league starts with one URL, for the season before Sleeper; its paste then names the rest.
- A paste is one request, and ESPN only serves lineups (`mBoxscore`) and transactions (`mTransactions2`) one week per request, so a pasted season has team scores, standings, playoffs and the draft but no per-player lineups or transactions.

Seasons before 2018 are requested from `/leagueHistory/{id}?seasonId=`, and a 401/404 retries the other URL form.

Not carried over: Sleeper-keyed `scoring_settings` (so Writer's Notes projections fall back to averages on ESPN years), avatars for owners not matched to a Sleeper account, and traded draft picks.
