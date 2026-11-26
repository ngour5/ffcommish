export default function SeasonGraphLoading() {
  return (
    <div className="flex-1 flex flex-col items-center px-4 py-16">
      <div className="w-full max-w-4xl animate-pulse">
        <div className="h-4 w-28 bg-gray-800 rounded mb-4" />
        <div className="h-8 w-44 bg-gray-800 rounded mb-2" />
        <div className="h-4 w-64 bg-gray-800 rounded mb-8" />
        <div className="flex gap-1.5 mb-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-8 w-24 bg-gray-800 rounded-[10px]" />
          ))}
        </div>
        <div className="h-[340px] bg-gray-900 rounded-xl mb-3" />
        <div className="h-8 bg-gray-900 rounded-lg mb-3" />
        <div className="flex flex-wrap gap-1.5">
          {Array.from({ length: 8 }, (_, i) => (
            <div key={i} className="h-7 w-36 bg-gray-800 rounded-lg" />
          ))}
        </div>
      </div>
    </div>
  );
}
