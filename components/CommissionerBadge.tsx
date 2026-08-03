'use client';

import { useRouter } from 'next/navigation';

export default function CommissionerBadge() {
  const router = useRouter();

  async function handleLogout() {
    await fetch('/api/auth', { method: 'DELETE' });
    router.refresh();
  }

  return (
    <div className="flex items-center gap-3">
      <span className="text-xs font-bold bg-green-500/20 text-green-400 border border-green-500/40 px-3 py-1 rounded-full">
        COMMISSIONER MODE
      </span>
      <button
        onClick={handleLogout}
        className="text-xs text-gray-500 hover:text-gray-300 transition-colors"
      >
        Log out
      </button>
    </div>
  );
}
