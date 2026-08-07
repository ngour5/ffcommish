export default function OwnerLoading() {
  return (
    <main className="flex-1 flex flex-col items-center px-4 py-16">
      <div className="w-full max-w-2xl animate-pulse">
        <div className="h-4 w-32 bg-gray-800 rounded mb-6" />

        <div className="flex items-center gap-4 mb-6">
          <div className="w-16 h-16 rounded-full bg-gray-800 shrink-0" />
          <div className="flex-1 flex flex-col gap-2">
            <div className="h-7 w-48 bg-gray-800 rounded" />
            <div className="h-4 w-32 bg-gray-800 rounded" />
          </div>
        </div>

        <div className="flex gap-2 mb-6">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-8 w-28 bg-gray-800 rounded-full" />
          ))}
        </div>

        <div className="bg-gray-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 flex items-center justify-between">
            <div className="h-5 w-32 bg-gray-700 rounded" />
            <div className="h-5 w-5 bg-gray-700 rounded" />
          </div>
          <div className="border-t border-gray-700 px-5 py-5 flex flex-col gap-5">
            <div className="flex gap-2">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="h-8 w-16 bg-gray-700 rounded-full" />
              ))}
            </div>
            <div className="h-64 bg-gray-700/60 rounded" />
          </div>
        </div>
      </div>
    </main>
  );
}
