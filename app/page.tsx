import { USE_MOCK_DATA } from '@/lib/mock-data';
import { auth } from '@/lib/auth-config';
import { HomeSearch } from '@/components/HomeSearch';

export default async function HomePage() {
  const session = await auth();
  const signedIn = !!session?.user;
  const hasSleeperUsername = !!session?.user?.sleeperUsername;

  const submitLabel = signedIn && !hasSleeperUsername
    ? 'Update Sleeper username'
    : 'Search';

  return (
    <div className="flex-1 flex flex-col items-center px-4 py-16">
      {USE_MOCK_DATA && (
        <div className="w-full max-w-xl mb-6 bg-yellow-900/40 border border-yellow-600/50 text-yellow-300 text-sm px-4 py-2 rounded-lg text-center">
          Test Mode — using mock data
        </div>
      )}

      <div className="w-full max-w-xl">
        <h1 className="text-4xl font-bold text-green-400 mb-2 tracking-tight">FF Commish</h1>
        <p className="text-gray-400 mb-8">Enter your Sleeper username to find your leagues.</p>

        <HomeSearch submitLabel={submitLabel} />
      </div>
    </div>
  );
}
