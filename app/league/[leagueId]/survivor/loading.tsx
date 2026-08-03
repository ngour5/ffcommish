export default function SurvivorLoading() {
  return (
    <main className="flex-1 flex flex-col items-center px-4 py-16">
      <div className="w-full max-w-2xl animate-pulse">
        <div className="h-4 w-24 bg-gray-800 rounded mb-6" />
        <div className="h-8 w-32 bg-gray-800 rounded mb-6" />
        <div className="h-28 bg-gray-800 rounded-2xl mb-4" />
        <div className="h-20 bg-gray-800 rounded-xl mb-8" />
        <div className="h-3 w-28 bg-gray-800 rounded mb-4" />
        <div className="flex flex-col gap-3">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="flex gap-4">
              <div className="w-2 h-2 rounded-full bg-gray-700 mt-1.5 shrink-0" />
              <div className="flex flex-col gap-1 pb-4">
                <div className="h-3 w-12 bg-gray-700 rounded" />
                <div className="h-4 w-36 bg-gray-700 rounded" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </main>
  );
}
