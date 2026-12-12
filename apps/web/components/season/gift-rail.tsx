'use client';

import type { CatalogProductDto } from '@lean-poizon/shared';
import { useEffect, useState } from 'react';

import { catalogApi } from '../../lib/api-client';
import { useSeason } from '../../lib/season';
import { CatalogCard } from '../ui/catalog-card';
import { ScrollRow } from '../ui/scroll-row';
import { Bauble } from './new-year-decor';

/**
 * «Новогодние находки» — a horizontal row on top of the New Year shop.
 * Phones swipe it; with a mouse (desktop site, Telegram Desktop) there are
 * arrows, and the row can be dragged.
 */
export function GiftRail({ seed, onOpen }: { seed: string; onOpen: (spuId: string) => void }) {
  const season = useSeason();
  const [items, setItems] = useState<CatalogProductDto[] | null>(null);

  useEffect(() => {
    if (season !== 'newyear' || items) return;
    catalogApi
      .gifts(seed)
      .then((res) => setItems(res.items))
      .catch(() => setItems([]));
  }, [season, seed, items]);

  if (season !== 'newyear' || !items?.length) return null;

  return (
    <section className="min-w-0">
      <div className="mb-2.5 flex items-center gap-2.5">
        <Bauble className="lh-swing h-[22px] w-[18px] shrink-0" />
        <h2 className="text-[15px] font-bold leading-tight text-white lg:text-base">
          Новогодние находки
        </h2>
      </div>
      <ScrollRow className="-mx-4 snap-x gap-2.5 px-4 pb-1 [contain:inline-size] lg:mx-0 lg:gap-3 lg:px-0 [@media(hover:hover)]:snap-none">
        {items.map((product) => (
          <div key={product.spuId} className="w-[148px] shrink-0 snap-start select-none lg:w-[188px]">
            <CatalogCard product={product} onClick={() => onOpen(product.spuId)} />
          </div>
        ))}
      </ScrollRow>
    </section>
  );
}
