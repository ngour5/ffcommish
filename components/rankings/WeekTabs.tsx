'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { WeekMeta } from '@/lib/local-storage';

interface Props {
  weeks: WeekMeta[];
  selectedWeek: number;
  leagueId: string;
  rootLeagueId?: string;
}

export default function WeekTabs({ weeks, selectedWeek, leagueId, rootLeagueId }: Props) {
  const router = useRouter();
  const scrollRef = useRef<HTMLDivElement>(null);
  const activeRef = useRef<HTMLButtonElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const updateArrows = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    setCanScrollLeft(el.scrollLeft > 0);
    setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 1);
  }, []);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    updateArrows();
    el.addEventListener('scroll', updateArrows, { passive: true });
    const ro = new ResizeObserver(updateArrows);
    ro.observe(el);
    return () => { el.removeEventListener('scroll', updateArrows); ro.disconnect(); };
  }, [updateArrows]);

  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [selectedWeek]);

  function scroll(dir: 'left' | 'right') {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTo({ left: dir === 'left' ? 0 : el.scrollWidth, behavior: 'smooth' });
  }

  function weekHref(week: number) {
    const base = `/league/${leagueId}/rankings?week=${week}`;
    return rootLeagueId ? `${base}&rootLeagueId=${rootLeagueId}` : base;
  }

  return (
    <div className="relative mb-6">
      {canScrollLeft && selectedWeek !== weeks[0].week && (
        <div className="absolute left-0 top-0 bottom-1 flex items-center z-10">
          <div className="absolute left-0 w-10 h-full bg-gradient-to-r from-gray-950 to-transparent pointer-events-none" />
          <button
            onClick={() => scroll('left')}
            className="cursor-pointer relative z-10 w-7 h-7 flex items-center justify-center rounded-full bg-gray-800 border border-gray-700 text-gray-400 hover:text-white hover:border-gray-500 transition-colors"
            aria-label="Scroll left"
          >
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="8 2 4 6 8 10" />
            </svg>
          </button>
        </div>
      )}

      <div ref={scrollRef} className="flex gap-2 overflow-x-auto pb-1 scroll-smooth" style={{ scrollbarWidth: 'none' }}>
        {weeks.map(({ week, isDraft }) => {
          const active = week === selectedWeek;
          return (
            <button
              key={week}
              ref={active ? activeRef : null}
              onClick={() => router.push(weekHref(week))}
              className={`cursor-pointer px-4 py-1.5 rounded-full text-sm font-medium transition-colors flex-shrink-0 ${
                active
                  ? 'bg-green-600 text-white'
                  : 'bg-gray-800 text-gray-400 hover:text-white'
              }`}
            >
              Week {week}
              {isDraft && <span className="ml-1.5 text-xs opacity-70">Draft</span>}
            </button>
          );
        })}
      </div>

      {canScrollRight && selectedWeek !== weeks[weeks.length - 1].week && (
        <div className="absolute right-0 top-0 bottom-1 flex items-center z-10">
          <div className="absolute right-0 w-10 h-full bg-gradient-to-l from-gray-950 to-transparent pointer-events-none" />
          <button
            onClick={() => scroll('right')}
            className="cursor-pointer relative z-10 w-7 h-7 flex items-center justify-center rounded-full bg-gray-800 border border-gray-700 text-gray-400 hover:text-white hover:border-gray-500 transition-colors"
            aria-label="Scroll right"
          >
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="4 2 8 6 4 10" />
            </svg>
          </button>
        </div>
      )}
    </div>
  );
}
