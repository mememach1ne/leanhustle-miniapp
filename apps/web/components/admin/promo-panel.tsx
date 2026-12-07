'use client';

import type { AdminPromoDto, PromoKind } from '@lean-poizon/shared';
import { promoTitle } from '@lean-poizon/shared';
import { useEffect, useState } from 'react';

import { adminApi } from '../../lib/api-client';
import { extractAxiosMessage } from '../../lib/error-utils';
import { hapticNotification } from '../../lib/telegram-web-app';
import { FeedbackMessage } from '../ui/feedback-message';
import { SectionCard } from '../ui/section-card';

const field =
  'h-11 w-full min-w-0 rounded-[14px] border border-white/10 bg-white/5 px-3 text-sm text-white outline-none transition placeholder:text-white/30 focus:border-[var(--accent)]';
const label = 'mb-1.5 block text-[11px] font-medium uppercase tracking-wide text-[var(--muted)]';

function dateText(iso: string | null): string {
  if (!iso) return 'бессрочно';
  return `до ${new Date(iso).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short', timeZone: 'Europe/Moscow' })}`;
}

/** Admin «Промокоды»: make a code for a channel giveaway, copy code / link, switch off. */
export function PromoPanel() {
  const [promos, setPromos] = useState<AdminPromoDto[] | null>(null);
  const [kind, setKind] = useState<PromoKind>('minus');
  const [value, setValue] = useState('3');
  const [code, setCode] = useState('');
  const [maxActivations, setMaxActivations] = useState('1');
  const [orders, setOrders] = useState('1');
  const [expires, setExpires] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  useEffect(() => {
    adminApi
      .getPromos()
      .then(setPromos)
      .catch((err) =>
        setMessage({
          tone: 'error',
          text: extractAxiosMessage(err) ?? 'Не удалось загрузить промокоды',
        }),
      );
  }, []);

  const create = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const promo = await adminApi.createPromo({
        code: code.trim() || undefined,
        kind,
        value: Number(value.replace(',', '.')),
        maxActivations: Number(maxActivations) || null,
        ordersPerActivation: Number(orders) || 1,
        expiresAt: expires || null,
        note: note.trim() || null,
      });
      setPromos((list) => [promo, ...(list ?? [])]);
      setCode('');
      setNote('');
      setMessage({
        tone: 'success',
        text: `Промокод ${promo.code} создан — скопируйте код или ссылку ниже.`,
      });
      hapticNotification('success');
    } catch (err) {
      setMessage({
        tone: 'error',
        text: extractAxiosMessage(err) ?? 'Не удалось создать промокод',
      });
      hapticNotification('error');
    } finally {
      setBusy(false);
    }
  };

  const copy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      hapticNotification('success');
      setTimeout(() => setCopied((c) => (c === key ? null : c)), 1800);
    } catch {
      hapticNotification('error');
    }
  };

  const toggle = async (promo: AdminPromoDto) => {
    try {
      const updated = await adminApi.setPromoActive(promo.id, !promo.active);
      setPromos((list) => (list ?? []).map((p) => (p.id === updated.id ? updated : p)));
    } catch (err) {
      setMessage({ tone: 'error', text: extractAxiosMessage(err) ?? 'Не удалось изменить' });
    }
  };

  const numericValue = Number(value.replace(',', '.'));

  return (
    <div className="space-y-4 lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-start lg:gap-4 lg:space-y-0">
      <SectionCard className="lg:p-5">
        <h2 className="text-base font-semibold text-white">Новый промокод</h2>
        <p className="mt-1 text-xs leading-5 text-white/55">
          Снижает комиссию. Клиент вводит код в «Лояльности» или открывает ссылку — код добавится
          сам.
        </p>

        <div className="mt-4 grid grid-cols-2 gap-1 rounded-[14px] border border-white/10 bg-white/[0.03] p-1">
          {(
            [
              ['minus', 'Минус к комиссии'],
              ['set', 'Комиссия ровно'],
            ] as const
          ).map(([k, text]) => (
            <button
              key={k}
              type="button"
              onClick={() => setKind(k)}
              className={`h-9 rounded-[10px] text-xs font-semibold transition ${
                kind === k ? 'bg-[var(--accent)] text-slate-950' : 'text-white/70 hover:text-white'
              }`}
            >
              {text}
            </button>
          ))}
        </div>

        <div className="mt-3 grid grid-cols-2 gap-3">
          <label className="block">
            <span className={label}>{kind === 'minus' ? 'Минус, %' : 'Комиссия, %'}</span>
            <input
              className={field}
              inputMode="decimal"
              value={value}
              onChange={(e) => setValue(e.target.value)}
            />
          </label>
          <label className="block">
            <span className={label}>Код</span>
            <input
              className={`${field} uppercase tracking-[0.06em]`}
              placeholder="случайный"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
            />
          </label>
          <label className="block">
            <span className={label}>Активаций</span>
            <input
              className={field}
              inputMode="numeric"
              placeholder="без лимита"
              value={maxActivations}
              onChange={(e) => setMaxActivations(e.target.value.replace(/\D/g, ''))}
            />
          </label>
          <label className="block">
            <span className={label}>Заказов на человека</span>
            <input
              className={field}
              inputMode="numeric"
              value={orders}
              onChange={(e) => setOrders(e.target.value.replace(/\D/g, ''))}
            />
          </label>
          <label className="block">
            <span className={label}>Действует до</span>
            <input
              className={field}
              type="date"
              value={expires}
              onChange={(e) => setExpires(e.target.value)}
            />
          </label>
          <label className="block">
            <span className={label}>Заметка</span>
            <input
              className={field}
              placeholder="розыгрыш 25.12"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </label>
        </div>

        <button
          type="button"
          onClick={create}
          disabled={
            busy || !Number.isFinite(numericValue) || (kind === 'minus' && numericValue <= 0)
          }
          className="mt-4 h-12 w-full rounded-[16px] bg-[var(--accent)] text-sm font-semibold text-slate-950 transition active:scale-[0.99] disabled:opacity-40"
        >
          {busy
            ? 'Создаём…'
            : `Создать: ${Number.isFinite(numericValue) ? promoTitle({ kind, value: numericValue }) : '…'}`}
        </button>
        {message ? (
          <div className="mt-3">
            <FeedbackMessage tone={message.tone}>{message.text}</FeedbackMessage>
          </div>
        ) : null}
      </SectionCard>

      <SectionCard className="lg:p-5">
        <h2 className="text-base font-semibold text-white">Промокоды</h2>
        {!promos ? (
          <p className="mt-3 text-sm text-white/40">Загрузка…</p>
        ) : promos.length === 0 ? (
          <p className="mt-3 text-sm text-white/40">Пока ни одного.</p>
        ) : (
          <ul className="mt-3 space-y-2.5">
            {promos.map((p) => (
              <li
                key={p.id}
                className={`rounded-[16px] border border-white/10 bg-white/[0.03] p-3 ${p.active ? '' : 'opacity-50'}`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-bold tracking-[0.06em] text-white">{p.code}</p>
                    <p className="mt-0.5 text-xs text-white/60">
                      {promoTitle(p)} ·{' '}
                      {p.ordersPerActivation === 1 ? '1 заказ' : `${p.ordersPerActivation} заказа`}{' '}
                      · {dateText(p.expiresAt)}
                    </p>
                    <p className="mt-0.5 text-[11px] text-white/40">
                      Активировали {p.activations}
                      {p.maxActivations ? ` из ${p.maxActivations}` : ''}
                      {p.note ? ` · ${p.note}` : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => toggle(p)}
                    className="shrink-0 rounded-full border border-white/10 px-2.5 py-1 text-[11px] text-white/70 transition hover:text-white"
                  >
                    {p.active ? 'Выключить' : 'Включить'}
                  </button>
                </div>
                <div className="mt-2.5 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => copy(`${p.id}:code`, p.code)}
                    className="h-9 rounded-[12px] border border-white/10 bg-white/5 text-xs font-semibold text-white transition active:scale-[0.98]"
                  >
                    {copied === `${p.id}:code` ? 'Скопировано' : 'Копировать код'}
                  </button>
                  <button
                    type="button"
                    onClick={() => copy(`${p.id}:link`, p.link)}
                    className="h-9 rounded-[12px] bg-[var(--accent)]/15 text-xs font-semibold text-[var(--accent)] transition active:scale-[0.98]"
                  >
                    {copied === `${p.id}:link` ? 'Скопировано' : 'Копировать ссылку'}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </SectionCard>
    </div>
  );
}
