'use client';

import { useState } from 'react';
import { useFormStatus } from 'react-dom';
import { parseEspnPaste } from '@/lib/espn-snapshot';

interface Props {
  action: (formData: FormData) => Promise<void>;
  espnLeagueId: string;
}

function SubmitButton({ disabled }: { disabled: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={disabled || pending}
      className="bg-green-600 hover:bg-green-500 disabled:opacity-50 text-white px-4 py-2 rounded-lg text-sm font-medium"
    >
      {pending ? 'Saving…' : 'Add season'}
    </button>
  );
}

/**
 * The box a commissioner pastes a private ESPN season's JSON into. The paste
 * is trimmed here so the upload is small (about 2 MB down to a few hundred
 * KB); the server parses and trims it again either way.
 */
export default function EspnPasteForm({ action, espnLeagueId }: Props) {
  const [text, setText] = useState('');

  let payload = text;
  let note: { ok: boolean; message: string } | null = null;
  if (text.trim()) {
    try {
      const seasons = parseEspnPaste(text);
      payload = JSON.stringify(seasons);
      const wrongLeague = seasons.some((season) => String(season.id) !== espnLeagueId);
      note = wrongLeague
        ? { ok: false, message: `That's a different ESPN league, not ${espnLeagueId}.` }
        : { ok: true, message: `Found ${seasons.map((season) => season.seasonId).join(', ')}.` };
    } catch (error) {
      note = { ok: false, message: error instanceof Error ? error.message : 'Could not read that.' };
    }
  }

  return (
    <form action={action} className="space-y-3">
      <textarea
        value={text}
        onChange={(event) => setText(event.target.value)}
        rows={6}
        placeholder='Paste what the ESPN link shows, starting with {"draftDetail"…'
        className="w-full bg-gray-900 border border-gray-700 rounded-lg px-3 py-2 text-xs font-mono text-white placeholder-gray-500 focus:outline-none focus:border-green-500"
      />
      <input type="hidden" name="paste" value={payload} />
      <div className="flex items-center justify-between gap-4">
        <p className={`text-xs ${note?.ok === false ? 'text-red-300' : 'text-gray-400'}`}>{note?.message ?? ''}</p>
        <SubmitButton disabled={!text.trim() || note?.ok === false} />
      </div>
    </form>
  );
}
