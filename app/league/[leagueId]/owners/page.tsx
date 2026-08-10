import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  getLeague,
  getLeagueChain,
  getLeagueRosters,
  getLeagueUsers,
  getLeagueWinnersBracket,
} from '@/lib/sleeper';

interface Props {
  params: Promise<{ leagueId: string }>;
  searchParams: Promise<{ rootLeagueId?: string }>;
}

interface OwnerRow {
  userId: string;
  displayName: string;
  avatar: string | null;
  wins: number;
  losses: number;
  ties: number;
  championships: number;
  currentRosterId: number | null;
}

export default async function OwnersPage({ params, searchParams }: Props) {
  const [{ leagueId }, { rootLeagueId }] = await Promise.all([params, searchParams]);
  const chainRootId = rootLeagueId ?? leagueId;

  const league = await getLeague(leagueId).catch(() => null);
  if (!league) notFound();

  const chain = await getLeagueChain(chainRootId, { revalidate: 300 });

  const perSeason = await Promise.all(
    chain.map(async ({ leagueId: yearLeagueId }) => {
      const [rosters, users, bracket] = await Promise.all([
        getLeagueRosters(yearLeagueId, { revalidate: 300 }).catch(() => []),
        getLeagueUsers(yearLeagueId, { revalidate: 300 }).catch(() => []),
        getLeagueWinnersBracket(yearLeagueId, { revalidate: 300 }).catch(() => []),
      ]);
      return { yearLeagueId, rosters, users, bracket };
    }),
  );

  const byOwner = new Map<string, OwnerRow>();

  for (const { yearLeagueId, rosters, users, bracket } of perSeason) {
    const userMap = new Map(users.map((u) => [u.user_id, u]));

    // Aggregate playoff W-L from the winners bracket; regular-season W-L
    // comes from roster.settings which Sleeper limits to the regular season.
    const playoffWins = new Map<number, number>();
    const playoffLosses = new Map<number, number>();
    for (const match of bracket) {
      if (match.w !== null && match.l !== null) {
        playoffWins.set(match.w, (playoffWins.get(match.w) ?? 0) + 1);
        playoffLosses.set(match.l, (playoffLosses.get(match.l) ?? 0) + 1);
      }
    }
    const championRosterId = bracket.find((m) => m.p === 1 && m.w !== null)?.w ?? null;

    for (const r of rosters) {
      const ownerIds = [r.owner_id, ...(r.co_owners ?? [])].filter(Boolean);
      for (const userId of ownerIds) {
        const u = userMap.get(userId);
        const existing = byOwner.get(userId);
        const row: OwnerRow = existing ?? {
          userId,
          displayName: u?.display_name ?? userId,
          avatar: u?.avatar ?? null,
          wins: 0,
          losses: 0,
          ties: 0,
          championships: 0,
          currentRosterId: null,
        };
        row.wins += (r.settings?.wins ?? 0) + (playoffWins.get(r.roster_id) ?? 0);
        row.losses += (r.settings?.losses ?? 0) + (playoffLosses.get(r.roster_id) ?? 0);
        row.ties += r.settings?.ties ?? 0;
        if (championRosterId !== null && r.roster_id === championRosterId) {
          row.championships += 1;
        }
        if (u?.display_name) row.displayName = u.display_name;
        if (u?.avatar) row.avatar = u.avatar;
        if (yearLeagueId === leagueId && row.currentRosterId === null) {
          row.currentRosterId = r.roster_id;
        }
        byOwner.set(userId, row);
      }
    }
  }

  const rows = [...byOwner.values()]
    .map((row) => {
      const games = row.wins + row.losses + row.ties;
      const pct = games > 0 ? (row.wins + row.ties * 0.5) / games : 0;
      return { ...row, games, pct };
    })
    .sort((a, b) => {
      if (b.pct !== a.pct) return b.pct - a.pct;
      if (b.wins !== a.wins) return b.wins - a.wins;
      return a.displayName.localeCompare(b.displayName);
    });

  const backHref = rootLeagueId
    ? `/league/${leagueId}?rootLeagueId=${rootLeagueId}`
    : `/league/${leagueId}`;

  return (
    <main className="flex-1 flex flex-col items-center px-4 py-16">
      <div className="w-full max-w-2xl">
        <div className="mb-2">
          <Link href={backHref} className="text-sm text-gray-500 hover:text-green-400 transition-colors">
            &larr; Back to League
          </Link>
        </div>
        <h1 className="text-3xl font-bold text-green-400 mb-2 tracking-tight">Owner Hub</h1>
        <p className="text-gray-500 text-sm mb-8 font-mono">All-time W-L (regular season + playoffs)</p>

        <div className="bg-gray-800 border border-gray-700 rounded-xl overflow-hidden">
          {rows.map((row, i) => {
            const record = row.ties > 0
              ? `${row.wins}-${row.losses}-${row.ties}`
              : `${row.wins}-${row.losses}`;
            const params = new URLSearchParams();
            params.set('name', row.displayName);
            if (rootLeagueId) params.set('rootLeagueId', rootLeagueId);
            const href = row.currentRosterId !== null
              ? `/league/${leagueId}/owner/${row.currentRosterId}?${params.toString()}`
              : null;

            const inner = (
              <div className="flex items-center gap-4 px-5 py-4 hover:bg-gray-700/40 transition-colors">
                <div className="text-gray-500 text-sm font-mono w-6 shrink-0 text-right">{i + 1}</div>
                {row.avatar ? (
                  <img
                    src={`https://sleepercdn.com/avatars/thumbs/${row.avatar}`}
                    alt=""
                    className="w-10 h-10 rounded-full object-cover bg-gray-700 shrink-0"
                  />
                ) : (
                  <div className="w-10 h-10 rounded-full bg-gray-700 flex items-center justify-center shrink-0">
                    🏈
                  </div>
                )}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="text-white font-semibold truncate group-hover:underline underline-offset-2">{row.displayName}</span>
                    {row.championships > 0 && (
                      <span
                        className="text-sm shrink-0"
                        title={`${row.championships} championship${row.championships === 1 ? '' : 's'}`}
                      >
                        {'👑'.repeat(row.championships)}
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-gray-500 font-mono">{row.pct.toFixed(3).replace(/^0/, '')} win%</div>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-green-400 font-mono font-semibold">{record}</div>
                  <div className="text-xs text-gray-500 font-mono">{row.games} GP</div>
                </div>
              </div>
            );

            return href ? (
              <Link
                key={row.userId}
                href={href}
                className="block border-b border-gray-700 last:border-b-0 group"
              >
                {inner}
              </Link>
            ) : (
              <div key={row.userId} className="border-b border-gray-700 last:border-b-0 opacity-60">
                {inner}
              </div>
            );
          })}
        </div>
      </div>
    </main>
  );
}
