'use client';

import { useState } from 'react';

export default function ShareButton() {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    await navigator.clipboard.writeText(window.location.href);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <button
      onClick={handleCopy}
      className="px-3 py-1.5 bg-gray-800 border border-gray-700 hover:border-green-500 text-sm text-gray-300 hover:text-green-400 rounded-lg transition-colors"
    >
      {copied ? 'Copied!' : 'Share'}
    </button>
  );
}
