"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function SleeperUsernameForm({
  currentUsername,
}: {
  currentUsername: string | null;
}) {
  const router = useRouter();
  const [username, setUsername] = useState(currentUsername ?? "");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!username.trim()) return;

    setLoading(true);
    setError(null);
    setSaved(false);

    try {
      const res = await fetch("/api/user/sleeper-username", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ username: username.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Failed to save username");
      }
      setSaved(true);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-3">
      <label htmlFor="sleeper-username" className="text-sm text-gray-400">
        Sleeper username
      </label>
      <div className="flex gap-2">
        <input
          id="sleeper-username"
          type="text"
          value={username}
          onChange={(e) => {
            setUsername(e.target.value);
            setSaved(false);
            setError(null);
          }}
          placeholder="e.g. namang"
          className="flex-1 rounded-md bg-gray-900 border border-gray-700 px-3 py-2 text-white placeholder:text-gray-500 focus:outline-none focus:border-green-400"
          disabled={loading}
          autoComplete="off"
        />
        <button
          type="submit"
          disabled={loading || !username.trim() || username.trim() === currentUsername}
          className="px-4 py-2 rounded-md bg-green-500 text-black font-medium hover:bg-green-400 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
        >
          {loading ? "Saving…" : "Save"}
        </button>
      </div>
      {error && <p className="text-sm text-red-400">{error}</p>}
      {saved && !error && <p className="text-sm text-green-400">Saved.</p>}
    </form>
  );
}
