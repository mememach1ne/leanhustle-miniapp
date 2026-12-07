'use client';

import type { CatalogProductDto } from '@lean-poizon/shared';
import { useEffect, useState } from 'react';

import { catalogApi } from '../../lib/api-client';
import { useSeason } from '../../lib/season';
import { CatalogCard } from '../ui/catalog-card';
import { Bauble } from './new-year-decor';

/** «Новогодние находки» — Christmas / Year of the Horse editions and gift sets on top of the New Year shop. */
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
    <section>
      <div className="mb-2.5 flex items-center gap-2.5">
        <Bauble className="lh-swing h-[22px] w-[18px] shrink-0" />
        <div className="min-w-0">
          <h2 className="text-[15px] font-bold leading-tight text-white lg:text-base">
            Новогодние находки
          </h2>
          <p className="truncate text-[11px] text-white/45">
            Рождество, Год Лошади и подарочные наборы
          </p>
        </div>
      </div>
      <div className="-mx-4 flex snap-x gap-2.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none] lg:mx-0 lg:gap-3 lg:px-0 [&::-webkit-scrollbar]:hidden">
        {items.map((product) => (
          <div key={product.spuId} className="w-[148px] shrink-0 snap-start lg:w-[188px]">
            <CatalogCard product={product} onClick={() => onOpen(product.spuId)} />
          </div>
        ))}
      </div>
    </section>
  );
}
