export default function RivalriesLoading() {
  return (
    <main className="flex-1 flex flex-col items-center px-4 py-16">
      <div className="w-full max-w-2xl animate-pulse">
        <div className="h-4 w-24 bg-gray-800 rounded mb-6" />
        <div className="h-8 w-36 bg-gray-800 rounded mb-8" />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-8">
          <div className="h-14 bg-gray-800 rounded-lg" />
          <div className="h-14 bg-gray-800 rounded-lg" />
        </div>
        <div className="h-28 bg-gray-800 rounded-xl mb-4" />
        <div className="h-20 bg-gray-800 rounded-xl mb-8" />
        <div className="space-y-3">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-14 bg-gray-800 rounded-lg" />
          ))}
        </div>
      </div>
    </main>
  );
}
