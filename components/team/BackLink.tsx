'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

interface Props {
  fallbackHref: string;
  fallbackLabel: string;
}

export default function BackLink({ fallbackHref, fallbackLabel }: Props) {
  const router = useRouter();
  const [canGoBack, setCanGoBack] = useState(false);

  useEffect(() => {
    setCanGoBack(window.history.length > 1);
  }, []);

  if (!canGoBack) {
    return (
      <Link href={fallbackHref} className="text-sm text-gray-500 hover:text-green-400 transition-colors">
        &larr; {fallbackLabel}
      </Link>
    );
  }

  return (
    <button
      type="button"
      onClick={() => router.back()}
      className="text-sm text-gray-500 hover:text-green-400 transition-colors"
    >
      &larr; Back
    </button>
  );
}
