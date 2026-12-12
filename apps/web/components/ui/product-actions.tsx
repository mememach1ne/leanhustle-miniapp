'use client';

import { poizonProductUrl } from '@lean-poizon/shared';
import { useEffect, useRef, useState } from 'react';

import { hapticNotification, hapticSelection } from '../../lib/telegram-web-app';
import { MarketplaceLogo } from './marketplace-logo';

/** Opens the product in our mini app — a friend sees the price with delivery right away. */
export const productShareLink = (spuId: string) =>
  `https://t.me/lh_poizonbot?startapp=p_${encodeURIComponent(spuId)}`;

const chip =
  'flex h-9 items-center gap-1.5 rounded-full bg-[#131415]/75 px-3 text-[12.5px] font-bold text-white backdrop-blur transition active:scale-95';

/**
 * Top-left of a product card (the close button is top-right): «Poizon ↗»
 * opens the product on Poizon (phone: the page with «open in the app»,
 * desktop: its QR code), «Поделиться» sends our link to a chat, copies it or
 * hands it to other apps.
 */
export function ProductActions({ spuId, title }: { spuId: string; title: string }) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const link = productShareLink(spuId);
  const text = `${title} — цена с доставкой в LEAN HUSTLE`;
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => {
      if (!boxRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [open]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      hapticNotification('success');
      setTimeout(() => {
        setCopied(false);
        setOpen(false);
      }, 1200);
    } catch {
      hapticNotification('error');
    }
  };

  const item =
    'flex w-full items-center gap-2.5 rounded-[12px] px-3 py-2.5 text-left !text-[13px] !font-semibold text-white transition hover:bg-white/[0.06] active:bg-white/10';

  return (
    <div ref={boxRef} className="absolute left-6 top-8 z-10 flex gap-1.5">
      <a href={poizonProductUrl(spuId)} target="_blank" rel="noreferrer" className={chip}>
        <MarketplaceLogo marketplace="poizon" className="h-4 w-4 shrink-0 rounded-[4px]" />
        Poizon
        <svg viewBox="0 0 24 24" className="h-3 w-3 opacity-70" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M7 17 17 7M9 7h8v8" />
        </svg>
      </a>
      <button
        type="button"
        aria-label="Поделиться"
        aria-expanded={open}
        onClick={() => {
          setOpen((v) => !v);
          hapticSelection();
        }}
        className={`${chip} w-9 justify-center px-0`}
      >
        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2.1} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M12 15V3M7.5 7.5 12 3l4.5 4.5" />
          <path d="M5 12v6.5A2.5 2.5 0 0 0 7.5 21h9a2.5 2.5 0 0 0 2.5-2.5V12" />
        </svg>
      </button>

      {open ? (
        <div className="lg-surface-strong absolute left-0 top-11 w-[230px] rounded-[18px] p-1.5 shadow-[0_16px_40px_rgba(0,0,0,0.55)]">
          <a
            href={`https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(text)}`}
            target="_blank"
            rel="noreferrer"
            onClick={() => setOpen(false)}
            className={item}
          >
            <svg viewBox="0 0 24 24" className="h-[18px] w-[18px] shrink-0 text-[var(--accent)]" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="m21 4-18 7 6.5 2.5M21 4l-3.5 16-8-6.5M21 4 9.5 13.5V19l3-3.5" />
            </svg>
            Отправить в Telegram
          </a>
          <button type="button" onClick={copy} className={item}>
            <svg viewBox="0 0 24 24" className="h-[18px] w-[18px] shrink-0 text-[var(--accent)]" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              {copied ? (
                <path d="m5 12.5 4.5 4.5L19 7.5" />
              ) : (
                <>
                  <rect x="8.5" y="8.5" width="12" height="12" rx="2.5" />
                  <path d="M15.5 8.5V6A2.5 2.5 0 0 0 13 3.5H6A2.5 2.5 0 0 0 3.5 6v7A2.5 2.5 0 0 0 6 15.5h2.5" />
                </>
              )}
            </svg>
            {copied ? 'Ссылка скопирована' : 'Скопировать ссылку'}
          </button>
          {canShare ? (
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                void navigator.share({ title, text, url: link }).catch(() => undefined);
              }}
              className={item}
            >
              <svg viewBox="0 0 24 24" className="h-[18px] w-[18px] shrink-0 text-[var(--accent)]" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden>
                <circle cx="6" cy="12" r="1.6" />
                <circle cx="12" cy="12" r="1.6" />
                <circle cx="18" cy="12" r="1.6" />
              </svg>
              Другие приложения
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
