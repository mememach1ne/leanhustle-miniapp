'use client';

import type { CatalogProductDto } from '@lean-poizon/shared';
import { useCallback, useEffect, useRef, useState } from 'react';

import { catalogApi } from '../../lib/api-client';
import { useSeason } from '../../lib/season';
import { CatalogCard } from '../ui/catalog-card';
import { Bauble } from './new-year-decor';

function Arrow({ dir }: { dir: 'left' | 'right' }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className="h-5 w-5"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={dir === 'left' ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'} />
    </svg>
  );
}

/**
 * «Новогодние находки» — a horizontal row on top of the New Year shop.
 * Phones swipe it; with a mouse (desktop site, Telegram Desktop) there are
 * arrows, and the row can be dragged.
 */
export function GiftRail({ seed, onOpen }: { seed: string; onOpen: (spuId: string) => void }) {
  const season = useSeason();
  const [items, setItems] = useState<CatalogProductDto[] | null>(null);
  const rowRef = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ start: true, end: false });
  const drag = useRef<{ x: number; left: number; moved: boolean } | null>(null);

  useEffect(() => {
    if (season !== 'newyear' || items) return;
    catalogApi
      .gifts(seed)
      .then((res) => setItems(res.items))
      .catch(() => setItems([]));
  }, [season, seed, items]);

  const updateEdges = useCallback(() => {
    const row = rowRef.current;
    if (!row) return;
    setEdges({
      start: row.scrollLeft <= 4,
      end: row.scrollLeft + row.clientWidth >= row.scrollWidth - 4,
    });
  }, []);

  useEffect(() => {
    updateEdges();
    window.addEventListener('resize', updateEdges);
    return () => window.removeEventListener('resize', updateEdges);
  }, [items, updateEdges]);

  const page = (dir: 1 | -1) => {
    const row = rowRef.current;
    if (!row) return;
    row.scrollBy({ left: dir * Math.max(200, row.clientWidth * 0.85), behavior: 'smooth' });
  };

  if (season !== 'newyear' || !items?.length) return null;

  const arrowClass =
    'absolute top-[calc(50%-22px)] z-[3] hidden h-11 w-11 place-items-center rounded-full border border-white/10 bg-[#1b1c1e]/90 text-white shadow-[0_8px_20px_rgba(0,0,0,0.5)] backdrop-blur transition hover:border-[var(--accent)]/50 hover:text-[var(--accent)] [@media(hover:hover)]:grid';

  return (
    <section className="min-w-0">
      <div className="mb-2.5 flex items-center gap-2.5">
        <Bauble className="lh-swing h-[22px] w-[18px] shrink-0" />
        <h2 className="text-[15px] font-bold leading-tight text-white lg:text-base">
          Новогодние находки
        </h2>
      </div>
      <div className="relative">
        {!edges.start ? (
          <button
            type="button"
            aria-label="Назад"
            onClick={() => page(-1)}
            className={`${arrowClass} -left-3`}
          >
            <Arrow dir="left" />
          </button>
        ) : null}
        {!edges.end ? (
          <button
            type="button"
            aria-label="Дальше"
            onClick={() => page(1)}
            className={`${arrowClass} -right-3`}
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
            rowRef.current.scrollLeft = d.left - dx;
          }}
          onPointerUp={() => {
            setTimeout(() => (drag.current = null), 0);
          }}
          onPointerLeave={() => {
            drag.current = null;
          }}
          onClickCapture={(e) => {
            // A drag is not a click on the card under the mouse.
            if (drag.current?.moved) {
              e.preventDefault();
              e.stopPropagation();
            }
          }}
          className="-mx-4 flex snap-x gap-2.5 overflow-x-auto px-4 pb-1 [contain:inline-size] [scrollbar-width:none] lg:mx-0 lg:gap-3 lg:px-0 [&::-webkit-scrollbar]:hidden [&_img]:pointer-events-none [@media(hover:hover)]:cursor-grab [@media(hover:hover)]:snap-none"
        >
          {items.map((product) => (
            <div
              key={product.spuId}
              className="w-[148px] shrink-0 snap-start select-none lg:w-[188px]"
            >
              <CatalogCard product={product} onClick={() => onOpen(product.spuId)} />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
