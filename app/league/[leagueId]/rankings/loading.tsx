export default function RankingsLoading() {
  return (
    <main className="flex-1 flex flex-col items-center px-4 py-16">
      <div className="w-full max-w-2xl animate-pulse">
        <div className="h-4 w-24 bg-gray-800 rounded mb-6" />
        <div className="h-8 w-48 bg-gray-800 rounded mb-6" />
        <div className="flex gap-2 mb-6">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-8 w-20 bg-gray-800 rounded-full" />
          ))}
        </div>
        <div className="flex flex-col gap-3">
          {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
            <div key={i} className="bg-gray-800 rounded-xl px-5 py-4 flex gap-5">
              <div className="w-10 h-8 bg-gray-700 rounded" />
              <div className="flex-1 flex flex-col gap-2">
                <div className="h-4 w-40 bg-gray-700 rounded" />
                <div className="h-3 w-24 bg-gray-700 rounded" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </main>
  );
}
