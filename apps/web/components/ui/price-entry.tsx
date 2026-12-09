'use client';

import type {
  DewuProductSku,
  DewuResolvedProduct,
  PricingCalculationResult,
} from '@lean-poizon/shared';
import { formatPriceRange, isPriceOutlier, priceRangeOf, skuPriceStatus } from '@lean-poizon/shared';
import { useEffect, useRef, useState } from 'react';

import { pricingApi } from '../../lib/api-client';
import { extractAxiosMessage } from '../../lib/error-utils';
import { hapticNotification } from '../../lib/telegram-web-app';

/** Wait for the client to finish typing before pricing. */
const SETTLE_MS = 500;

const parsePrice = (raw: string): number | null => {
  const value = Number(raw.replace(',', '.'));
  return Number.isFinite(value) && value >= 1 && value <= 500000 ? value : null;
};

/** Caption under a size. */
export const skuPriceLabel = (sku: DewuProductSku, formatted: string): string => {
  const status = skuPriceStatus(sku);
  if (status === 'price_unknown') return 'Уточнить цену';
  return status === 'no_offers' ? 'Нет в наличии' : formatted;
};

/** Sizes that can be ordered: priced or with a price to clarify. */
export const orderableCount = (product: DewuResolvedProduct): number =>
  product.skus.filter((sku) => skuPriceStatus(sku) !== 'no_offers').length;

/**
 * A size the engine has no price for: the client types the price from Poizon
 * and the total is calculated as they type, or asks the manager in one tap.
 * Render with `key={sku.dwSkuId}` — every size starts clean.
 */
export function PriceEntry({
  product,
  sku,
  poizonUrl,
  onPricing,
}: {
  product: DewuResolvedProduct;
  sku: DewuProductSku;
  /**
   * «Открыть на Poizon» (the shop: the client may not have seen the price).
   * Phones only — on desktop Dewu redirects to a page without the product.
   */
  poizonUrl?: string;
  /** The total for the typed price; null while there's none. */
  onPricing: (pricing: PricingCalculationResult | null) => void;
}) {
  const [confirmed, setConfirmed] = useState(skuPriceStatus(sku) !== 'no_offers');
  const [raw, setRaw] = useState('');
  const [settled, setSettled] = useState<number | null>(null);
  const [isCounting, setIsCounting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [help, setHelp] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const boxRef = useRef<HTMLDivElement>(null);
  const onPricingRef = useRef(onPricing);
  onPricingRef.current = onPricing;

  const price = parsePrice(raw);
  const range = priceRangeOf(product);

  useEffect(() => {
    boxRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, []);

  useEffect(() => {
    onPricingRef.current(null);
    setSettled(null);
    setError(null);
    setIsCounting(price !== null);
    if (price === null) return;

    let cancelled = false;
    const timer = setTimeout(() => {
      setSettled(price);
      pricingApi
        .calculate({
          product: {
            ...product,
            skus: [{ ...sku, isAvailable: true, priceYuan: price }],
          },
          dwSkuId: sku.dwSkuId,
        })
        .then((result) => {
          if (cancelled) return;
          onPricingRef.current(result);
          // «В корзину» has just appeared at the bottom — keep the field and the hint above it.
          requestAnimationFrame(() =>
            boxRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }),
          );
        })
        .catch((requestError) => {
          if (!cancelled) {
            setError(extractAxiosMessage(requestError) ?? 'Не удалось посчитать. Попробуйте ещё раз.');
          }
        })
        .finally(() => {
          if (!cancelled) setIsCounting(false);
        });
    }, SETTLE_MS);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [price, product, sku]);

  const askManager = async () => {
    setHelp('sending');
    try {
      await pricingApi.requestManagerHelp({
        dewuLink: product.originalLink,
        productTitle: product.title.slice(0, 500),
        size: [sku.size, sku.version].filter(Boolean).join(', ').slice(0, 100),
      });
      setHelp('sent');
      hapticNotification('success');
    } catch {
      setHelp('error');
      hapticNotification('error');
    }
  };

  return (
    <div ref={boxRef} className="mt-3 rounded-[20px] border border-white/10 bg-white/5 p-3.5">
      {!confirmed ? (
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm leading-5 text-[var(--muted)]">Не видим этот размер в продаже</p>
          <button
            type="button"
            onClick={() => setConfirmed(true)}
            className="h-11 shrink-0 rounded-[14px] bg-white/10 px-3.5 text-[13px] font-semibold text-white transition active:scale-95"
          >
            Есть на Poizon
          </button>
        </div>
      ) : (
        <>
          <div className="flex items-center justify-between gap-3">
            <p className="min-w-0 truncate text-sm font-semibold text-white">
              Цена на Poizon · {sku.size}
            </p>
            {poizonUrl ? (
              <a
                href={poizonUrl}
                target="_blank"
                rel="noreferrer"
                className="shrink-0 text-xs font-semibold lg:hidden"
              >
                <span className="text-[var(--accent)]">Открыть на Poizon</span>
              </a>
            ) : null}
          </div>

          <div className="mt-2.5 flex flex-col gap-2 min-[360px]:flex-row">
            <div className="relative min-w-0 flex-1">
              <input
                type="text"
                inputMode="decimal"
                autoFocus
                value={raw}
                onChange={(event) => setRaw(event.target.value.replace(/[^\d.,]/g, '').slice(0, 9))}
                placeholder={range ? formatPriceRange(range) : 'Цена'}
                aria-label={`Цена размера ${sku.size} на Poizon в юанях`}
                className="h-12 w-full rounded-[14px] border border-white/10 bg-white/5 pl-4 pr-9 text-lg font-semibold text-white placeholder:font-normal placeholder:text-slate-500 focus:border-[var(--accent)] focus:outline-none"
              />
              <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 font-semibold text-[var(--accent)]">
                ¥
              </span>
            </div>
            {help !== 'sent' ? (
              <button
                type="button"
                onClick={askManager}
                disabled={help === 'sending'}
                className="h-12 shrink-0 rounded-[14px] bg-white/10 px-3.5 text-[13px] font-semibold text-white transition active:scale-95 disabled:opacity-50"
              >
                {help === 'sending' ? 'Отправляем…' : 'Не знаю цену'}
              </button>
            ) : null}
          </div>

          {help === 'sent' ? (
            <p className="mt-2 text-xs leading-5 text-emerald-200">
              Запрос отправлен, менеджер напишет в Telegram
            </p>
          ) : null}
          {help === 'error' ? (
            <p className="mt-2 text-xs leading-5 text-rose-300">
              Запрос не отправился, попробуйте ещё раз
            </p>
          ) : null}
          {settled !== null && range && isPriceOutlier(settled, range) ? (
            <p className="mt-2 text-xs leading-5 text-amber-200">
              Другие размеры стоят {formatPriceRange(range)} ¥. Проверьте цену
            </p>
          ) : null}
          {error ? <p className="mt-2 text-xs leading-5 text-rose-300">{error}</p> : null}
          {isCounting ? <p className="mt-2 text-xs text-[var(--muted)]">Считаем…</p> : null}
        </>
      )}
    </div>
  );
}
