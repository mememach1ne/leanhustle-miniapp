'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

function Arrow({ dir }: { dir: 'left' | 'right' }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className="h-[55%] w-[55%]"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d={dir === 'left' ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'} />
    </svg>
  );
}

const ARROW_SIZE = { sm: 'h-8 w-8', md: 'h-11 w-11' };

/**
 * A horizontal row that works with a mouse too (desktop site, Telegram
 * Desktop — its window is phone-wide): drag it, or press the arrows that show
 * at its ends while there's more to see; arrows appear only on devices with a
 * mouse. Fingers swipe as before. Use it for every sideways row.
 *
 * `className` styles the scrolling row itself (gap, padding, negative margins);
 * `arrows` places the arrows (default just outside the row's edges).
 */
export function ScrollRow({
  children,
  className = '',
  size = 'md',
  arrows = { left: '-left-3', right: '-right-3' },
}: {
  children: React.ReactNode;
  className?: string;
  size?: 'sm' | 'md';
  arrows?: { left: string; right: string };
}) {
  const rowRef = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ start: true, end: true });
  const drag = useRef<{ x: number; left: number; moved: boolean } | null>(null);

  const updateEdges = useCallback(() => {
    const row = rowRef.current;
    if (!row) return;
    setEdges({
      start: row.scrollLeft <= 4,
      end: row.scrollLeft + row.clientWidth >= row.scrollWidth - 4,
    });
  }, []);

  useEffect(() => {
    const row = rowRef.current;
    if (!row) return;
    updateEdges();
    // Content (images, a new list) changes the width without a scroll event.
    const observer = new ResizeObserver(updateEdges);
    observer.observe(row);
    [...row.children].forEach((child) => observer.observe(child));
    return () => observer.disconnect();
  }, [children, updateEdges]);

  const page = (dir: 1 | -1) => {
    const row = rowRef.current;
    if (!row) return;
    row.scrollBy({ left: dir * Math.max(160, row.clientWidth * 0.8), behavior: 'smooth' });
  };

  const arrowClass = [
    'absolute top-1/2 z-[3] hidden -translate-y-1/2 place-items-center rounded-full border border-white/10 bg-[#1b1c1e]/90 text-white shadow-[0_8px_20px_rgba(0,0,0,0.5)] backdrop-blur transition hover:border-[var(--accent)]/50 hover:text-[var(--accent)] [@media(hover:hover)_and_(pointer:fine)]:grid',
    ARROW_SIZE[size],
  ].join(' ');

  return (
    <div className="relative min-w-0">
      {!edges.start ? (
        <button
          type="button"
          aria-label="Назад"
          onClick={() => page(-1)}
          className={`${arrowClass} ${arrows.left}`}
        >
          <Arrow dir="left" />
        </button>
      ) : null}
      {!edges.end ? (
        <button
          type="button"
          aria-label="Дальше"
          onClick={() => page(1)}
          className={`${arrowClass} ${arrows.right}`}
        >
          <Arrow dir="right" />
        </button>
      ) : null}
      <div
        ref={rowRef}
        onScroll={updateEdges}
        onPointerDown={(e) => {
          if (e.pointerType !== 'mouse' || !rowRef.current) return;
          drag.current = { x: e.clientX, left: rowRef.current.scrollLeft, moved: false };
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d || !rowRef.current) return;
          const dx = e.clientX - d.x;
          if (Math.abs(dx) > 5) d.moved = true;
          if (d.moved) rowRef.current.scrollLeft = d.left - dx;
        }}
        onPointerUp={() => {
          setTimeout(() => (drag.current = null), 0);
        }}
        onPointerLeave={() => {
          drag.current = null;
        }}
        onClickCapture={(e) => {
          // A drag is not a click on what's under the mouse.
          if (drag.current?.moved) {
            e.preventDefault();
            e.stopPropagation();
          }
        }}
        className={`flex overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden [&_img]:pointer-events-none [@media(hover:hover)_and_(pointer:fine)]:cursor-grab ${className}`}
      >
        {children}
      </div>
    </div>
  );
}
