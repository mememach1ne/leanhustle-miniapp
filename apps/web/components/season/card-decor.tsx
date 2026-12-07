'use client';

import { useId, useState } from 'react';

import { useSeason } from '../../lib/season';

/*
 * New Year decoration on a card's top edge — a different one per card
 * (picked from the card's React id, so it stays the same while the card
 * lives): a snow cap over the left or right corner, a fir branch with
 * baubles, icicles, a snowman peeking over the edge, a gift box. Drawn on
 * the card's top border (the card is `position: relative` in the theme).
 */

/** Shared by every decoration: on top of the card's edge, never catching taps. */
const BASE: React.CSSProperties = {
  position: 'absolute',
  zIndex: 2,
  pointerEvents: 'none',
  overflow: 'visible',
  filter: 'drop-shadow(0 2px 2px rgba(0,0,0,0.38))',
};

const SNOW_TOP = '#ffffff';
const SNOW_SHADE = '#cfe0ee';

function Sparkle({
  x,
  y,
  delay,
  size = 3,
}: {
  x: number;
  y: number;
  delay: number;
  size?: number;
}) {
  const s = size;
  return (
    <path
      d={`M${x} ${y - s}L${x + s * 0.28} ${y - s * 0.28}L${x + s} ${y}L${x + s * 0.28} ${y + s * 0.28}L${x} ${y + s}L${x - s * 0.28} ${y + s * 0.28}L${x - s} ${y}L${x - s * 0.28} ${y - s * 0.28}Z`}
      fill="#ffffff"
      className="lh-sparkle"
      style={{ animationDelay: `${delay}s` }}
    />
  );
}

function SnowGradient({ id }: { id: string }) {
  return (
    <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stopColor={SNOW_TOP} />
      <stop offset="0.62" stopColor="#f1f7fc" />
      <stop offset="1" stopColor={SNOW_SHADE} />
    </linearGradient>
  );
}

/** Snow lying over the card's top-left corner (mirrored for the right one). */
function CornerCap({ uid, right }: { uid: string; right: boolean }) {
  const g = `snow-${uid}`;
  return (
    <svg
      viewBox="0 0 196 44"
      aria-hidden
      style={{
        ...BASE,
        top: -13,
        width: 196,
        height: 44,
        ...(right ? { right: -4, transform: 'scaleX(-1)' } : { left: -4 }),
      }}
    >
      <defs>
        <SnowGradient id={g} />
      </defs>
      {/* the drift: lumpy top, inner side following the card's rounded corner (r 24) */}
      <path
        d="M3 36 C0 30 0 22 4 16 C7 10 13 6 20 5 C23 1.5 31 0 37 2.5 C42 -0.5 51 0 55 3.5 C61 1 70 1.5 75 4.5 C82 2 91 2.5 96 5.5 C103 3 112 3.5 117 6.5 C124 4.5 133 5 138 8 C145 6.5 153 7.5 158 10 C165 9 173 10.5 178 12.5 C184 12 190 13.5 192 15.5 C193 18 189 19 185 18.2 L40 17.8 C30 18 22 20 18 24 C14 28 12 31 12 34 C12 38 8 40 6 39.5 C4 39 3 38 3 36 Z"
        fill={`url(#${g})`}
      />
      {/* soft shade under the top lumps */}
      <path
        d="M20 13 C40 11.5 80 12 112 14.5"
        stroke="#dbe8f3"
        strokeWidth="1.2"
        fill="none"
        opacity="0.8"
      />
      {/* icicles */}
      <path d="M46 17.5 h5.6 c0 4 -1.5 8.4 -2.8 8.4 s-2.8 -4.4 -2.8 -8.4Z" fill="#e3eef8" />
      <path d="M80 17.5 h4.2 c0 3 -1 5.6 -2.1 5.6 s-2.1 -2.6 -2.1 -5.6Z" fill="#e3eef8" />
      <path d="M63 17.6 h3 c0 2 -0.7 3.8 -1.5 3.8 s-1.5 -1.8 -1.5 -3.8Z" fill="#e3eef8" />
      <Sparkle x={26} y={9} delay={0} />
      <Sparkle x={62} y={7.5} delay={1.3} size={2.4} />
      <Sparkle x={98} y={11} delay={2.1} size={2.2} />
      <path d="M128 17.8 h5 c0 3.6 -1.3 7.4 -2.5 7.4 s-2.5 -3.8 -2.5 -7.4Z" fill="#e3eef8" />
      <path d="M160 18 h3.6 c0 2.6 -0.9 5 -1.8 5 s-1.8 -2.4 -1.8 -5Z" fill="#e3eef8" />
      <Sparkle x={146} y={10} delay={0.7} size={2.3} />
    </svg>
  );
}

/** A row of icicles of different lengths hanging under a thin snow line. */
function Icicles({ uid }: { uid: string }) {
  const g = `snow-${uid}`;
  const drops = [
    [8, 9],
    [15, 5],
    [27, 12],
    [36, 6],
    [49, 9],
    [61, 4],
    [70, 10],
    [83, 6],
    [92, 8],
  ];
  return (
    <svg
      viewBox="0 0 100 24"
      preserveAspectRatio="none"
      aria-hidden
      style={{ ...BASE, left: 18, top: -6, width: 'calc(100% - 36px)', height: 24 }}
    >
      <defs>
        <SnowGradient id={g} />
      </defs>
      <path d="M0 8 C10 4 25 4.5 50 4.5 C75 4.5 90 4 100 8 L100 9.5 L0 9.5 Z" fill={`url(#${g})`} />
      {drops.map(([x, len]) => (
        <path key={x} d={`M${x - 1.1} 9 h2.2 l-1.1 ${len}Z`} fill="#dceaf6" />
      ))}
    </svg>
  );
}

/** Fir branch with two baubles over the top-right corner. */
function Branch({ uid }: { uid: string }) {
  const r = `bauble-r-${uid}`;
  const y = `bauble-y-${uid}`;
  const needles: string[] = [];
  for (let i = 0; i < 17; i++) {
    const x = 8 + i * 5.4;
    const base = 12 + i * 0.55;
    needles.push(
      `M${x} ${base} l-4 -6`,
      `M${x} ${base} l-4.5 5`,
      `M${x + 2.6} ${base + 0.3} l-3 -7`,
    );
  }
  return (
    <svg
      viewBox="0 0 110 50"
      aria-hidden
      style={{ ...BASE, right: 12, top: -22, width: 132, height: 60 }}
    >
      <defs>
        <radialGradient id={r} cx="35%" cy="35%" r="70%">
          <stop offset="0" stopColor="#ff9aa2" />
          <stop offset="0.55" stopColor="#E5484D" />
          <stop offset="1" stopColor="#8f1d24" />
        </radialGradient>
        <radialGradient id={y} cx="35%" cy="35%" r="70%">
          <stop offset="0" stopColor="#FFE7A6" />
          <stop offset="0.55" stopColor="#E9B54A" />
          <stop offset="1" stopColor="#9C6B16" />
        </radialGradient>
      </defs>
      <path
        d="M2 12 C30 13 60 17 104 23"
        stroke="#5a3d25"
        strokeWidth="2.2"
        fill="none"
        strokeLinecap="round"
      />
      <path
        d={needles.join(' ')}
        stroke="#2f8a5f"
        strokeWidth="1.7"
        strokeLinecap="round"
        fill="none"
      />
      <path
        d={needles.filter((_, i) => i % 3 === 2).join(' ')}
        stroke="#1e6b47"
        strokeWidth="1.7"
        strokeLinecap="round"
        fill="none"
      />
      {/* snow on the branch */}
      <path
        d="M14 7.5 c3 -2.5 7 -2.5 9 0 c2 -1.8 6 -1.6 7.5 0.6 c-5 1.2 -12 1.2 -16.5 -0.6Z M48 10.5 c3 -2.2 7 -2.2 9 0.2 c-3.5 1 -6.5 1 -9 -0.2Z M74 14 c2.6 -2 6 -1.8 7.6 0.4 c-3 1 -5.5 0.9 -7.6 -0.4Z"
        fill="#f4f8fc"
      />
      <g className="lh-swing" style={{ transformOrigin: '40px 15px' }}>
        <path d="M40 15 v12" stroke="#c9d3dd" strokeWidth="0.8" />
        <rect x="37.6" y="26" width="4.8" height="2.6" rx="0.7" fill="#c9d3dd" />
        <circle cx="40" cy="35" r="7.4" fill={`url(#${r})`} />
        <ellipse cx="37.4" cy="32.4" rx="1.6" ry="2.3" fill="rgba(255,255,255,0.6)" />
      </g>
      <g className="lh-swing" style={{ transformOrigin: '70px 19px', animationDelay: '-1.4s' }}>
        <path d="M70 19 v8" stroke="#c9d3dd" strokeWidth="0.8" />
        <rect x="68" y="26.2" width="4" height="2.2" rx="0.6" fill="#c9d3dd" />
        <circle cx="70" cy="33.4" r="5.6" fill={`url(#${y})`} />
        <ellipse cx="68.2" cy="31.4" rx="1.2" ry="1.8" fill="rgba(255,255,255,0.6)" />
      </g>
    </svg>
  );
}

/** Snowman peeking over the edge, holding on with twig hands. */
function Snowman({ uid, left }: { uid: string; left: boolean }) {
  const g = `snowman-${uid}`;
  return (
    <svg
      viewBox="0 0 64 40"
      aria-hidden
      style={{ ...BASE, top: -32, width: 64, height: 40, ...(left ? { left: 34 } : { right: 34 }) }}
    >
      <defs>
        <radialGradient id={g} cx="40%" cy="30%" r="75%">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="1" stopColor="#d4e3f0" />
        </radialGradient>
      </defs>
      {/* head: the lower part hides behind the edge */}
      <path d="M17 33 A15 15 0 0 1 47 33 Z" fill={`url(#${g})`} />
      {/* hat */}
      <path d="M19 19.5 h26 v3 h-26Z" fill="#2a2b2e" />
      <path d="M23 19.5 l2 -13 h14 l2 13Z" fill="#2a2b2e" />
      <path d="M23.6 16 h16.8 v2.6 h-16.8Z" fill="#E5484D" />
      {/* eyes blink, carrot nose */}
      <g className="lh-blink" style={{ transformOrigin: '32px 26px' }}>
        <circle cx="27.4" cy="26" r="1.5" fill="#1b1c1e" />
        <circle cx="36.6" cy="26" r="1.5" fill="#1b1c1e" />
      </g>
      <path d="M32 28.4 l7.5 1.6 l-7.5 1.4Z" fill="#F28C28" />
      {/* twig hands on the edge */}
      <path
        d="M12 33 l-5 -3.5 M9.4 31.2 l-1.4 -3 M52 33 l5 -3.5 M54.6 31.2 l1.4 -3"
        stroke="#6b4a2f"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      {/* snow on the edge around him */}
      <path d="M4 33 c4 -2.6 10 -2.6 14 0 Z M46 33 c4 -2.6 10 -2.6 14 0 Z" fill="#f4f8fc" />
    </svg>
  );
}

/** A gift box sitting on the edge. */
function Gift({ uid }: { uid: string }) {
  const g = `gift-${uid}`;
  return (
    <svg
      viewBox="0 0 40 34"
      aria-hidden
      style={{ ...BASE, left: 28, top: -27, width: 40, height: 34 }}
    >
      <defs>
        <linearGradient id={g} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#3fd6d8" />
          <stop offset="1" stopColor="#1a8f91" />
        </linearGradient>
      </defs>
      <rect x="7" y="14" width="26" height="19" rx="2.5" fill={`url(#${g})`} />
      <rect x="5" y="11" width="30" height="6" rx="2" fill="#29C3C5" />
      <rect x="17.6" y="11" width="4.8" height="22" fill="#F3C66B" />
      <g className="lh-bow" style={{ transformOrigin: '20px 11px' }}>
        <path d="M20 11 C14 3 8 5 10.5 9.5 C12 11.6 16 11.4 20 11Z" fill="#F3C66B" />
        <path d="M20 11 C26 3 32 5 29.5 9.5 C28 11.6 24 11.4 20 11Z" fill="#E9B54A" />
        <circle cx="20" cy="11" r="2" fill="#F7D88F" />
      </g>
      <path d="M9 14.5 c3 -1.6 7 -1.6 8 0Z M23 14.5 c3 -1.6 7 -1.6 9 0Z" fill="#f4f8fc" />
    </svg>
  );
}

export const DECOR_VARIANTS = 7;

/** One decoration by number (0..6). */
export function DecorVariant({ variant, uid }: { variant: number; uid: string }) {
  switch (variant % DECOR_VARIANTS) {
    case 0:
      return <CornerCap uid={uid} right={false} />;
    case 1:
      return <CornerCap uid={uid} right />;
    case 2:
      return <Branch uid={uid} />;
    case 3:
      return <Icicles uid={uid} />;
    case 4:
      return <Snowman uid={uid} left={false} />;
    case 5:
      return <Gift uid={uid} />;
    default:
      return <Branch uid={uid} />;
  }
}

/**
 * Cards take decorations in turn from a shuffled order (new each app launch),
 * so neighbours on a page never get the same one.
 */
const ORDER = [0, 1, 2, 3, 4, 5].sort(() => Math.random() - 0.5);
let turn = 0;
let lastVariant = -1;
function nextVariant(): number {
  let v = ORDER[turn++ % ORDER.length];
  if (v === lastVariant) v = ORDER[turn++ % ORDER.length];
  lastVariant = v;
  return v;
}

export function CardDecor() {
  const season = useSeason();
  const id = useId();
  const [variant] = useState(nextVariant);
  if (season !== 'newyear') return null;
  return <DecorVariant variant={variant} uid={id.replace(/[^a-zA-Z0-9]/g, '')} />;
}
