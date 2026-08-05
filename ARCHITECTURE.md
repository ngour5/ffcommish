# Architecture

## Stack

| Layer | Tool | Notes |
|---|---|---|
| Framework | Next.js (App Router) | Folder = route, `page.tsx` = page, `layout.tsx` = wrapper |
| Language | TypeScript | Shared types across Sleeper API responses and Prisma models |
| Styling | Tailwind CSS | Utility classes in JSX, dark theme, green accents |
| External data | Sleeper API | Public read-only REST at `https://api.sleeper.app/v1` |
| Persistence | Postgres (Neon) via Prisma | Users, Auth.js sessions/accounts, and `LeagueRanking` rows |
| Auth | Auth.js v5 + Google OAuth | Database-strategy sessions; Prisma adapter |
| Hosting | Vercel | Neon attached via the Vercel integration |

## Identity model

Two IDs live on a signed-in user:

- **`User.id`** — Auth.js's internal user id, used as the `authorId` foreign key on `LeagueRanking`.
- **`User.sleeperUserId`** — the Sleeper user id linked to the account. Used to look up leagues (`getUserLeagues`) and to check `is_owner` for the commissioner permission.

`session.user` is enriched in `lib/auth-config.ts` so server components can read `id`, `sleeperUsername`, and `sleeperUserId` off the session without extra DB round-trips.

## Auth flow

1. User clicks **Sign in with Google** in the header (`components/UserMenu.tsx`). Auth.js handles the OAuth handshake and writes `User`/`Account`/`Session` rows.
2. On first visit, `/account` (or the home-page search) prompts for a Sleeper username. `POST /api/user/sleeper-username` resolves it via `getUser(username)` and persists `sleeperUsername` + `sleeperUserId`. `GET /api/leagues?username=…` will also auto-save if the signed-in user hasn't linked one yet.
3. `isLeagueCommissioner(leagueId)` (`lib/auth.ts`) reads `sleeperUserId` from `auth()` and checks that Sleeper's `getLeagueUsers(leagueId)` includes a matching entry with `is_owner === true`.
4. `/league/{id}/rankings/edit` and `/league/{id}/rankings/import` redirect non-commissioners to `/`. `POST/DELETE /api/rankings` and `/api/rankings/import` return **401** when unsigned and **403** when signed-in but not a commissioner.

Anonymous visitors can still `GET /api/leagues?username=…` and read any `/league/{id}/rankings` page — sharing is public by URL, not gated.

## Data flow

```
Sleeper API
    │
    └── lib/sleeper.ts (typed fetch wrappers)
            │
            ├── app/api/leagues/route.ts             (username → leagues list)
            ├── app/api/user/sleeper-username/route.ts (resolve + persist)
            ├── lib/leagues.ts                       (getLeaguesForSleeperUser)
            └── lib/rankings.ts, survivor.ts, writers-notes.ts
                (called directly from server components)

Postgres (Neon) via Prisma
    │
    ├── lib/db.ts                                    (PrismaClient singleton)
    ├── lib/auth-config.ts                           (User/Account/Session tables via PrismaAdapter)
    └── lib/rankings-store.ts                        (LeagueRanking read/write/delete/list)
            │
            └── lib/rankings.ts                      (joins stored teams with Sleeper roster/user/matchup data
                                                      into TeamRankingEntry[])
```

## Project structure

```
app/
  layout.tsx                         # Root layout + <UserMenu> in header
  page.tsx                           # Signed-in → league dashboard; signed-out → Sleeper username search
  account/page.tsx                   # Link/change the Sleeper username on the current account
  api/
    auth/[...nextauth]/route.ts      # Auth.js v5 handlers (Google)
    leagues/route.ts                 # GET leagues for a username; auto-saves username onto signed-in user
    user/sleeper-username/route.ts   # POST to explicitly set/change the linked Sleeper username
    rankings/route.ts                # POST = save/publish week, DELETE = remove week (auth + commissioner)
    rankings/import/route.ts         # POST = bulk import .xlsx / .csv (auth + commissioner)
  league/[leagueId]/
    page.tsx                         # League hub: links to Power Rankings and Survivor
    rankings/page.tsx                # Public rankings viewer + commissioner edit mode (?mode=edit)
    rankings/edit/page.tsx           # Redirect shim → rankings?mode=edit (commissioner-gated)
    rankings/import/page.tsx         # Sheet import page (commissioner-gated)
    survivor/page.tsx                # Survivor pool: auto-computed from Sleeper matchups

components/
  UserMenu.tsx                       # "Sign in with Google" / avatar dropdown with "Sign out"
  HomeSearch.tsx                     # Client-side username search form (POSTs to /api/leagues)
  LeagueCard.tsx                     # League tile used on the home dashboard and search results
  rankings/
    CommissionerMenu.tsx             # ⋮ dropdown: Edit Week, Delete Week, + New Week, Import
    WeekTabs.tsx                     # Horizontal pill tabs for selecting a ranked week
    TeamCard.tsx                     # Team row: rank, owner, record, score, delta, description
    RankingsEditor.tsx               # Reorder, edit descriptions, save draft/publish
    WritersNotes.tsx                 # Collapsible reference panel
    SheetImporter.tsx                # File upload UI for .xlsx / .csv import

lib/
  sleeper.ts                         # Sleeper API client (typed fetch wrappers)
  db.ts                              # PrismaClient singleton (dev hot-reload safe)
  auth-config.ts                     # Auth.js config (Google provider, PrismaAdapter, session callback)
  auth.ts                            # isLeagueCommissioner() using session.sleeperUserId
  leagues.ts                         # getLeaguesForSleeperUser() shared by dashboard + API route
  rankings-store.ts                  # Prisma-backed LeagueRanking CRUD
  rankings.ts                        # buildRankingEntries(): joins LeagueRanking data with Sleeper data
  survivor.ts                        # computeSurvivorState()
  writers-notes.ts                   # buildWritersNotes(): per-team starter/bench/injury summary
  config.ts                          # SURVIVOR_FINAL_WEEK, SEASON env parsing

prisma/
  schema.prisma                      # User, Account, Session, VerificationToken, LeagueRanking
  migrations/                        # Generated migration history
```

## Data model

`prisma/schema.prisma` — key models:

- **`User`** — email, name, image, `sleeperUsername`, `sleeperUserId`, standard `createdAt`/`updatedAt`. Auth.js requires `emailVerified DateTime?`.
- **`Account`** / **`Session`** / **`VerificationToken`** — Auth.js adapter tables.
- **`LeagueRanking`** — `{ leagueId, week }` unique; `data: Json` stores `{ teams, isDraft }`; `authorId` FK to `User`. Indexed on `leagueId` for `getAllRankedWeeks`.

`lib/rankings-store.ts` upserts on `(leagueId, week)` and always attributes the row to the current session's `User.id`.

## Survivor edge cases

`computeSurvivorState` handles three season states:

| State | Detection | Behaviour |
|---|---|---|
| Pre-season | `display_week === 0` and not a past season | All teams remaining, no eliminations, no winner |
| In-progress | `display_week >= 1` and current season | Eliminates through `display_week - 1`. Current week renders as "awaiting scores" until `display_week` advances (typically Tuesday morning) |
| Past season / complete | `leagueSeason < nflState.season` or `remaining.size === 1` | Sets `isComplete: true`, declares winner |
