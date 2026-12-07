'use client';

import type { MyCommissionDto, MyPromoDto } from '@lean-poizon/shared';
import { promoTitle } from '@lean-poizon/shared';
import { useEffect, useRef, useState } from 'react';

import { loyaltyApi } from '../../lib/api-client';
import { extractAxiosMessage } from '../../lib/error-utils';
import { hapticNotification } from '../../lib/telegram-web-app';
import { SectionCard } from '../ui/section-card';

const pct = (value: number) => `${String(Math.round(value * 100) / 100).replace('.', ',')}%`;

function ordersText(n: number): string {
  const last = n % 10;
  const teen = n % 100 >= 11 && n % 100 <= 14;
  if (last === 1 && !teen) return `${n} заказ`;
  if (last >= 2 && last <= 4 && !teen) return `${n} заказа`;
  return `${n} заказов`;
}

function untilText(iso: string | null): string | null {
  if (!iso) return null;
  return `до ${new Date(iso).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', timeZone: 'Europe/Moscow' })}`;
}

function TicketIcon({ className = '' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      className={className}
    >
      <path
        d="M4 7.5A1.5 1.5 0 0 1 5.5 6h13A1.5 1.5 0 0 1 20 7.5V10a2 2 0 0 0 0 4v2.5a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 16.5V14a2 2 0 0 0 0-4V7.5Z"
        strokeLinejoin="round"
      />
      <path d="M14 6.5v11" strokeDasharray="1.6 2.2" strokeLinecap="round" />
    </svg>
  );
}

/**
 * «Промокод» on the loyalty page: the commission the next order gets, a code
 * field, and the activated codes. A link `startapp=promo_<code>` lands here
 * with ?promo=<code> and activates it straight away.
 */
export function PromoCard() {
  const [data, setData] = useState<MyCommissionDto | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);
  const [highlight, setHighlight] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);

  const reload = () =>
    loyaltyApi
      .getCommission()
      .then(setData)
      .catch(() => undefined);

  const activate = async (raw: string) => {
    const value = raw.trim();
    if (!value) return;
    setBusy(true);
    setMessage(null);
    try {
      const result = await loyaltyApi.activatePromo(value);
      setMessage({ tone: result.ok ? 'success' : 'error', text: result.message });
      hapticNotification(result.ok ? 'success' : 'error');
      if (result.ok) setCode('');
      await reload();
    } catch (err) {
      setMessage({
        tone: 'error',
        text: extractAxiosMessage(err) ?? 'Не получилось — попробуйте ещё раз.',
      });
      hapticNotification('error');
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    void reload();
    // Opened by a promo link: activate it and show the card.
    const fromLink = new URLSearchParams(window.location.search).get('promo');
    if (fromLink) {
      window.history.replaceState(null, '', window.location.pathname);
      setHighlight(true);
      setTimeout(
        () => cardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }),
        200,
      );
      setTimeout(() => setHighlight(false), 2400);
      void activate(fromLink);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const lowered = data && data.effectivePercent < data.basePercent;

  return (
    <div
      ref={cardRef}
      className={`rounded-[24px] transition-shadow duration-700 ${highlight ? 'shadow-[0_0_0_2px_var(--accent)]' : ''}`}
    >
      <SectionCard>
        <div className="flex items-center gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[14px] bg-[var(--accent)]/12 text-[var(--accent)]">
            <TicketIcon className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-semibold text-white">Промокод</h2>
            {data ? (
              <p className="mt-0.5 text-xs text-white/60">
                Комиссия на следующий заказ:{' '}
                {lowered ? (
                  <span className="mr-1 text-white/35 line-through">{pct(data.basePercent)}</span>
                ) : null}
                <span className={lowered ? 'font-semibold text-[var(--accent)]' : 'text-white'}>
                  {pct(data.effectivePercent)}
                </span>
              </p>
            ) : null}
          </div>
        </div>

        {data?.personalPercent !== null && data?.personalPercent !== undefined ? (
          <p className="mt-4 rounded-[16px] border border-[var(--accent)]/25 bg-[var(--accent)]/10 px-3 py-2.5 text-xs leading-5 text-white/80">
            У вас личные условия — комиссия {pct(data.personalPercent)} на все заказы. Промокоды не
            нужны.
          </p>
        ) : (
          <>
            <form
              className="mt-4 flex gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                void activate(code);
              }}
            >
              <input
                value={code}
                onChange={(event) => setCode(event.target.value.toUpperCase())}
                placeholder="Введите промокод"
                enterKeyHint="done"
                autoCapitalize="characters"
                autoCorrect="off"
                spellCheck={false}
                maxLength={32}
                className="h-12 min-w-0 flex-1 rounded-[16px] border border-white/10 bg-white/5 px-3.5 text-[15px] font-semibold tracking-[0.08em] text-white outline-none transition placeholder:font-normal placeholder:tracking-normal placeholder:text-white/35 focus:border-[var(--accent)]"
              />
              <button
                type="submit"
                disabled={busy || !code.trim()}
                className="h-12 shrink-0 rounded-[16px] bg-[var(--accent)] px-5 text-sm font-semibold text-slate-950 transition active:scale-[0.98] disabled:opacity-40"
              >
                {busy ? '…' : 'Применить'}
              </button>
            </form>

            {message ? (
              <p
                className={`mt-2.5 text-xs leading-5 ${message.tone === 'success' ? 'text-[var(--accent)]' : 'text-rose-300'}`}
              >
                {message.text}
              </p>
            ) : null}

            {data?.promos.length ? (
              <ul className="mt-4 space-y-2">
                {data.promos.map((promo: MyPromoDto) => {
                  const applied = data.applied?.code === promo.code;
                  const until = untilText(promo.expiresAt);
                  return (
                    <li
                      key={promo.code}
                      className={`flex items-center gap-3 rounded-[16px] border px-3 py-2.5 ${
                        applied
                          ? 'border-[var(--accent)]/35 bg-[var(--accent)]/[0.07]'
                          : 'border-white/10 bg-white/[0.03]'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-white">
                          {promoTitle(promo)}
                          <span className="ml-2 text-[11px] font-medium tracking-[0.06em] text-white/40">
                            {promo.code}
                          </span>
                        </p>
                        <p className="mt-0.5 text-[11px] text-white/50">
                          Ещё на {ordersText(promo.ordersLeft)}
                          {until ? ` · ${until}` : ''}
                        </p>
                      </div>
                      {applied ? (
                        <span className="shrink-0 rounded-full bg-[var(--accent)] px-2.5 py-1 text-[10px] font-bold text-slate-950">
                          Применится
                        </span>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="mt-3 text-[11px] leading-4 text-white/45">
                Промокоды разыгрываем в канале. Скидка сама применится к следующему заказу.
              </p>
            )}
          </>
        )}
      </SectionCard>
    </div>
  );
}
