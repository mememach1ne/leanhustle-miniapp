'use client';

import { TAB_ROUTES } from '@lean-poizon/shared';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';

import { getAppTabs } from '../../lib/navigation';
import { useSeason } from '../../lib/season';
import { useAuthStore } from '../../store/auth-store';
import { GlassLens } from '../liquid-glass';
import { SantaHat, SeasonalTabIcon } from '../season/new-year-decor';

export function BottomNavigation() {
  const pathname = usePathname();
  const user = useAuthStore((state) => state.user);
  const tabs = getAppTabs(user?.staffRole).filter((tab) => tab.href !== TAB_ROUTES.PROFILE);
  const isProfileActive = pathname?.startsWith(TAB_ROUTES.PROFILE) ?? false;
  const initial = (user?.firstName ?? user?.username ?? '?').slice(0, 1).toUpperCase();
  const season = useSeason();
  const activeHref = tabs.find((tab) => pathname?.startsWith(tab.href))?.href ?? null;
  // The lens sets off on the tap, not when the next page has loaded.
  const [pendingHref, setPendingHref] = useState<string | null>(null);
  useEffect(() => setPendingHref(null), [pathname]);
  const selectedHref = pendingHref ?? activeHref;

  return (
    <nav className="fixed bottom-[max(0.75rem,env(safe-area-inset-bottom))] left-1/2 z-20 flex w-[calc(100%-24px)] max-w-md -translate-x-1/2 items-center gap-2 lg:hidden">
      {/* The selection travels between tabs as a glass lens (Liquid Glass UI). */}
      <ul
        role="tablist"
        data-glass-host=""
        className="lg-island relative isolate flex h-16 flex-1 items-center justify-around rounded-full px-1.5"
      >
        <GlassLens value={selectedHref} />
        {tabs.map((tab) => {
          const isActive = tab.href === selectedHref;

          return (
            <li key={tab.href} className="flex-1">
              <Link
                href={tab.href}
                onClick={() => setPendingHref(tab.href)}
                role="tab"
                aria-selected={isActive}
                className={[
                  'relative mx-auto flex h-14 max-w-[76px] flex-col items-center justify-center gap-0.5 rounded-full text-[10.5px] font-bold transition-colors [[data-glass-moving]_&]:transition-none',
                  isActive ? 'text-[var(--accent)]' : 'text-[#8a8d93]',
                ].join(' ')}
              >
                {isActive ? (
                  <span
                    aria-hidden
                    data-glass-highlight=""
                    className="absolute inset-0 rounded-full bg-[#21383b] [[data-glass-moving]_&]:opacity-0"
                  />
                ) : null}
                <span className="relative z-20 flex flex-col items-center gap-0.5">
                  <SeasonalTabIcon href={tab.href}>{tab.icon}</SeasonalTabIcon>
                  <span>{tab.label}</span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>

      <Link
        href={TAB_ROUTES.PROFILE}
        aria-label="Профиль"
        className={[
          'lg-island relative grid h-16 w-16 shrink-0 place-items-center rounded-full',
          isProfileActive ? 'ring-2 ring-[var(--accent)]' : '',
        ].join(' ')}
      >
        {user?.photoUrl ? (
          <img
            src={user.photoUrl}
            alt=""
            className="h-12 w-12 rounded-full object-cover"
            loading="lazy"
            decoding="async"
          />
        ) : (
          <span className="grid h-12 w-12 place-items-center rounded-full bg-[linear-gradient(135deg,#5b4bd6,#29C3C5)] text-lg font-extrabold text-white">
            {initial}
          </span>
        )}
        {season === 'newyear' ? (
          <SantaHat className="pointer-events-none absolute -right-1 -top-2.5 h-[24px] w-[28px] rotate-[20deg]" />
        ) : null}
      </Link>
    </nav>
  );
}
