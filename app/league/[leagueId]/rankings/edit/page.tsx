import { redirect } from 'next/navigation';

interface Props {
  params: Promise<{ leagueId: string }>;
  searchParams: Promise<{ week?: string }>;
}

export default async function RankingsEditPage({ params, searchParams }: Props) {
  const [{ leagueId }, { week }] = await Promise.all([params, searchParams]);
  const weekPart = week ? `&week=${week}` : '';
  redirect(`/league/${leagueId}/rankings?mode=edit${weekPart}`);
}
