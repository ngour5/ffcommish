export default function SeasonValueLoading() {
  return (
    <main className="flex-1 flex flex-col items-center px-4 py-16">
      <div className="w-full max-w-5xl animate-pulse">
        <div className="h-4 w-24 bg-gray-800 rounded mb-6" />
        <div className="h-8 w-48 bg-gray-800 rounded mb-2" />
        <div className="h-4 w-64 bg-gray-800 rounded mb-6" />
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
          <div className="h-56 bg-gray-800 rounded-2xl" />
          <div className="h-56 bg-gray-800 rounded-2xl" />
        </div>
        <div className="h-96 bg-gray-800 rounded-2xl" />
      </div>
    </main>
  );
}
