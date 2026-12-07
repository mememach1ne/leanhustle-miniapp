'use client';

import { daysToNewYear, newYearArrival } from '@lean-poizon/shared';

import { useSeason } from '../../lib/season';

/* New Year decorations — custom SVG only (no emoji). Each one renders nothing
   outside the New Year theme, so they can sit in the layout permanently. */

const BULB_COLORS = ['#29C3C5', '#F3C66B', '#FF6B7A', '#BFE9FF'];

/** Garland of soft twinkling lights hanging along the top of the header. */
export function Garland({ className = '' }: { className?: string }) {
  const season = useSeason();
  if (season !== 'newyear') return null;
  return (
    // The lights sit in an absolute row, so they never widen the page (a plain
    // flex row of 28 bulbs made the desktop page ~1570 px wide).
    <div
      aria-hidden
      className={`pointer-events-none relative h-[26px] min-w-0 overflow-hidden ${className}`}
    >
      <div className="absolute left-0 top-0 flex">
        {Array.from({ length: 36 }, (_, i) => {
          const color = BULB_COLORS[i % BULB_COLORS.length];
          return (
            <svg key={i} viewBox="0 0 56 26" className="h-[26px] w-14 shrink-0">
              <path
                d="M0 3 Q28 13 56 3"
                fill="none"
                stroke="rgba(214,228,240,0.38)"
                strokeWidth="1.3"
              />
              <rect x="25.6" y="7" width="4.8" height="3.6" rx="1" fill="#5b6470" />
              <ellipse
                cx="28"
                cy="16"
                rx="3.9"
                ry="5.6"
                fill={color}
                className="lh-bulb"
                style={{ animationDelay: `${(i * 0.37) % 2.4}s`, color }}
              />
              <ellipse cx="26.8" cy="14" rx="1" ry="1.9" fill="rgba(255,255,255,0.55)" />
            </svg>
          );
        })}
      </div>
    </div>
  );
}

export function SantaHat({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 20" aria-hidden className={className}>
      <path
        d="M4.2 13.6C5.4 8 9.4 3.6 14.6 3.1c2.6-.3 4.3 1.3 4.9 3.7l-1.5 1c-.8-1.4-2-1.7-3-1.1-1.8 1.2-2 4.5-1.7 6.9Z"
        fill="#E5484D"
      />
      <path
        d="M8 6.5c1.6-1.6 3.6-2.6 5.6-2.9"
        stroke="#ff8a8f"
        strokeWidth="0.9"
        fill="none"
        opacity="0.7"
      />
      <rect x="2.6" y="12.6" width="13" height="4.6" rx="2.3" fill="#F5F7FA" />
      <circle cx="19.4" cy="8.2" r="2.4" fill="#F5F7FA" />
    </svg>
  );
}

export function Bauble({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 24" aria-hidden className={className}>
      <defs>
        <radialGradient id="lh-bauble" cx="35%" cy="35%" r="70%">
          <stop offset="0" stopColor="#FFE7A6" />
          <stop offset="0.55" stopColor="#E9B54A" />
          <stop offset="1" stopColor="#9C6B16" />
        </radialGradient>
      </defs>
      <path d="M10 0.8v3.2" stroke="#c9d3dd" strokeWidth="1" />
      <rect x="7.4" y="3.6" width="5.2" height="3" rx="0.8" fill="#c9d3dd" />
      <circle cx="10" cy="14.6" r="8" fill="url(#lh-bauble)" />
      <path
        d="M3 13.4c4.6 2 9.4 2 14 0"
        stroke="rgba(255,255,255,0.45)"
        strokeWidth="1"
        fill="none"
      />
      <ellipse cx="7.2" cy="11.4" rx="1.6" ry="2.4" fill="rgba(255,255,255,0.6)" />
    </svg>
  );
}

export function Snowflake({ className = '' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
    >
      <path d="M12 2v20M3.3 7l17.4 10M3.3 17L20.7 7" />
      <path d="M9.5 3.8 12 6l2.5-2.2M9.5 20.2 12 18l2.5 2.2M4 10.4l3.2-.6-1-3.1M20 13.6l-3.2.6 1 3.1M4 13.6l3.2.6-1 3.1M20 10.4l-3.2-.6 1-3.1" />
    </svg>
  );
}

/** Tab icon with its New Year accessory (hat on the shop, bauble on the cart). */
export function SeasonalTabIcon({ href, children }: { href: string; children: React.ReactNode }) {
  const season = useSeason();
  const hat = season === 'newyear' && href.startsWith('/catalog');
  const bauble = season === 'newyear' && href.startsWith('/cart');
  return (
    <span className="relative inline-flex">
      {children}
      {hat ? (
        <SantaHat className="absolute -right-[9px] -top-[9px] h-[13px] w-[15px] rotate-[18deg]" />
      ) : null}
      {bauble ? (
        <Bauble className="lh-swing absolute -right-[7px] -top-[6px] h-[12px] w-[10px]" />
      ) : null}
    </span>
  );
}

/** Snow resting on top of the logo. */
export function LogoSnowCap() {
  const season = useSeason();
  if (season !== 'newyear') return null;
  return (
    <svg
      viewBox="0 0 34 10"
      aria-hidden
      className="pointer-events-none absolute -top-[4px] left-0 h-[10px] w-full drop-shadow-[0_1px_1px_rgba(0,0,0,0.35)]"
    >
      <path
        d="M1 7C1 3.5 3 1.6 6.5 2.4c1.8-1.9 4.6-2 6.6-.6 2-1.6 5-1.4 6.8.2 2.2-1.4 5-1 6.6.8C29.8 2.2 33 3.6 33 7c-.6 1.5-2 1.6-3.2 1-1.4 1.4-3.4 1.2-4.4.1-1.6 1.3-4 1.3-5.4 0-1.6 1.3-4 1.2-5.3-.1-1.5 1.2-3.8 1.1-5-.3C8.4 9 6 9.2 4.6 7.9 3.4 8.8 1.6 8.6 1 7Z"
        fill="#F4F8FC"
      />
    </svg>
  );
}

function daysWord(n: number): string {
  const last = n % 10;
  const teen = n % 100 >= 11 && n % 100 <= 14;
  if (last === 1 && !teen) return 'день';
  if (last >= 2 && last <= 4 && !teen) return 'дня';
  return 'дней';
}

/** «До Нового года 24 дня» — a quiet line on top of the shop. */
export function NewYearCountdown() {
  const season = useSeason();
  if (season !== 'newyear') return null;
  const days = daysToNewYear();
  const january = days > 300;
  const text = january
    ? 'С Новым годом!'
    : days <= 1
      ? 'Новый год уже завтра'
      : `До Нового года ${days} ${daysWord(days)}`;
  const hint = january
    ? 'Заказы после праздников едут в обычные сроки'
    : 'Успеет ли посылка — видно в корзине у способа доставки';
  return (
    <div className="flex items-center gap-2.5 rounded-[18px] border border-[#BFE9FF]/15 bg-[linear-gradient(110deg,rgba(191,233,255,0.08),rgba(41,195,197,0.06)_55%,rgba(243,198,107,0.07))] px-3.5 py-2.5">
      <Snowflake className="lh-spin-slow h-5 w-5 shrink-0 text-[#BFE9FF]" />
      <div className="min-w-0">
        <p className="text-sm font-semibold text-white">{text}</p>
        <p className="truncate text-[11px] text-white/50">{hint}</p>
      </div>
    </div>
  );
}

/** Delivery option line: will it arrive by 31 December (from today + buying + China + the option's days). */
export function NewYearArrivalBadge({
  daysMin,
  daysMax,
}: {
  daysMin: number | null;
  daysMax: number | null;
}) {
  const season = useSeason();
  if (season !== 'newyear') return null;
  const verdict = newYearArrival(daysMin, daysMax);
  if (!verdict) return null;
  const look =
    verdict === 'yes'
      ? 'border-[#F3C66B]/35 bg-[#F3C66B]/12 text-[#F7D88F]'
      : verdict === 'maybe'
        ? 'border-[#BFE9FF]/25 bg-[#BFE9FF]/8 text-[#cfeeff]'
        : 'border-white/10 bg-white/[0.04] text-white/45';
  const text =
    verdict === 'yes'
      ? 'Успеет к Новому году'
      : verdict === 'maybe'
        ? 'Может успеть к Новому году'
        : 'Приедет после праздников';
  return (
    <span
      className={`mt-1.5 inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10.5px] font-semibold ${look}`}
    >
      {verdict === 'no' ? null : <Snowflake className="h-3 w-3" />}
      {text}
    </span>
  );
}
