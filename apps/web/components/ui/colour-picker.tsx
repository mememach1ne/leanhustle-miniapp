'use client';

import type { ColourGroup } from '../../lib/sku-colours';

/**
 * Colourways as photo tiles; the sizes of the chosen one go below. Scrolls
 * sideways on phones, wraps on desktop.
 */
export function ColourPicker({
  groups,
  value,
  onChange,
}: {
  groups: ColourGroup[];
  value: string;
  onChange: (group: ColourGroup) => void;
}) {
  return (
    <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none] lg:flex-wrap lg:overflow-visible">
      {groups.map((group) => {
        const selected = group.key === value;
        const soldOut = group.orderable === 0;
        return (
          <button
            key={group.key}
            type="button"
            onClick={() => onChange(group)}
            aria-pressed={selected}
            className="w-[84px] shrink-0 text-left transition active:scale-95"
          >
            <div
              className={[
                'grid h-[84px] w-[84px] place-items-center overflow-hidden rounded-[18px] bg-white',
                selected
                  ? 'ring-2 ring-[var(--accent)] ring-offset-2 ring-offset-[#1a1b1d]'
                  : 'ring-1 ring-white/10',
                soldOut ? 'opacity-45' : '',
              ].join(' ')}
            >
              {group.image ? (
                <img
                  src={group.image}
                  alt={group.label}
                  loading="lazy"
                  decoding="async"
                  className="h-full w-full object-contain p-1.5"
                />
              ) : null}
            </div>
            <div
              className={`mt-1.5 line-clamp-2 text-[11.5px] font-semibold leading-tight ${selected ? 'text-white' : 'text-white/75'}`}
            >
              {group.label}
            </div>
            <div className="mt-0.5 truncate text-[10.5px] text-[var(--muted)]">
              {soldOut ? 'Нет в наличии' : group.minPrice !== null ? `от ¥${Math.round(group.minPrice)}` : 'Уточнить цену'}
            </div>
          </button>
        );
      })}
    </div>
  );
}
