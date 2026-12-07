'use client';

import type { AdminUserDetailDto } from '@lean-poizon/shared';
import { ORDER_STATUS_LABELS, OrderStatus } from '@lean-poizon/shared';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';

import { EmptyState } from '../../../../../components/ui/empty-state';
import { FeedbackMessage } from '../../../../../components/ui/feedback-message';
import { LoadingBlock } from '../../../../../components/ui/loading-block';
import { PageSection } from '../../../../../components/ui/page-section';
import { SectionCard } from '../../../../../components/ui/section-card';
import { adminApi } from '../../../../../lib/api-client';
import { extractAxiosMessage } from '../../../../../lib/error-utils';
import { useAuthStore } from '../../../../../store/auth-store';

const STATUS_COLORS: Record<string, string> = {
  CREATED: 'bg-blue-400/15 text-blue-300 border-blue-300/30',
  PAYMENT_PENDING: 'bg-amber-400/15 text-amber-300 border-amber-300/30',
  PAID_AWAITING_PURCHASE: 'bg-orange-400/15 text-orange-300 border-orange-300/30',
  PURCHASED: 'bg-purple-400/15 text-purple-300 border-purple-300/30',
  TRACK_CODE_RECEIVED: 'bg-emerald-400/15 text-emerald-300 border-emerald-300/30',
};

export default function AdminUserDetailPage() {
  const params = useParams();
  const id = params.id as string;

  const [user, setUser] = useState<AdminUserDetailDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const isAdmin = useAuthStore((state) => state.user?.staffRole === 'ADMIN');
  const [commission, setCommission] = useState('');
  const [savingCommission, setSavingCommission] = useState(false);
  const [commissionNote, setCommissionNote] = useState<string | null>(null);

  useEffect(() => {
    void loadUser();
  }, [id]);

  const loadUser = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await adminApi.getUserById(id);
      setUser(data);
      setCommission(data.commissionPercent === null ? '' : String(data.commissionPercent));
    } catch (err) {
      setError(extractAxiosMessage(err) ?? 'Пользователь не найден');
    } finally {
      setLoading(false);
    }
  };

  const handleExport = async () => {
    if (!user) return;
    setExporting(true);
    try {
      const blob = await adminApi.exportUserExcel(id);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `orders_${user.username ?? id}_${new Date().toISOString().slice(0, 10)}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(extractAxiosMessage(err) ?? 'Ошибка экспорта');
    } finally {
      setExporting(false);
    }
  };

  const saveCommission = async (value: number | null) => {
    setSavingCommission(true);
    setCommissionNote(null);
    try {
      const result = await adminApi.setUserCommission(id, value);
      setCommission(result.commissionPercent === null ? '' : String(result.commissionPercent));
      setUser((u) => (u ? { ...u, commissionPercent: result.commissionPercent } : u));
      setCommissionNote(
        result.commissionPercent === null
          ? 'Обычная комиссия и скидки лояльности.'
          : `Сохранено: все цены клиента — с комиссией ${result.commissionPercent}%.`,
      );
    } catch (err) {
      setCommissionNote(extractAxiosMessage(err) ?? 'Не удалось сохранить');
    } finally {
      setSavingCommission(false);
    }
  };

  if (loading) {
    return (
      <PageSection>
        <LoadingBlock title="Загрузка" description="Загружаем клиента..." />
      </PageSection>
    );
  }

  if (!user) {
    return (
      <PageSection>
        <EmptyState title="Клиент не найден" description={error ?? ''} />
      </PageSection>
    );
  }

  return (
    <PageSection>
      {/* Back link */}
      <Link
        href="/admin"
        className="inline-flex items-center gap-1 text-sm text-[var(--muted)] transition hover:text-white"
      >
        &larr; Назад к клиентам
      </Link>

      {error ? <FeedbackMessage tone="error">{error}</FeedbackMessage> : null}

      {/* User header */}
      <SectionCard>
        <div className="flex items-start justify-between">
          <div>
            <h2 className="text-lg font-bold text-white">
              {user.username ? `@${user.username}` : user.firstName}
            </h2>
            <p className="mt-1 text-xs text-white/50">
              {user.firstName} {user.lastName ?? ''}
            </p>
            <p className="mt-0.5 text-xs text-white/40">
              Регистрация: {new Date(user.createdAt).toLocaleDateString('ru-RU')}
            </p>
          </div>
        </div>

        {/* Stats */}
        <div className="mt-3 grid grid-cols-3 gap-2 text-center">
          <div className="rounded-xl bg-white/5 px-2 py-2">
            <p className="text-sm font-bold text-white">{user.ordersCount}</p>
            <p className="text-[10px] text-white/40">Заказов</p>
          </div>
          <div className="rounded-xl bg-white/5 px-2 py-2">
            <p className="text-sm font-bold text-white">
              {user.averageCheckRub.toLocaleString('ru-RU')} ₽
            </p>
            <p className="text-[10px] text-white/40">Ср. чек</p>
          </div>
          <div className="rounded-xl bg-white/5 px-2 py-2">
            <p className="text-sm font-bold text-emerald-300">
              {user.totalProfitRub.toLocaleString('ru-RU')} ₽
            </p>
            <p className="text-[10px] text-white/40">Прибыль</p>
          </div>
        </div>
      </SectionCard>

      {isAdmin ? (
        <SectionCard>
          <h3 className="text-sm font-semibold text-white">Комиссия клиента</h3>
          <p className="mt-1 text-xs leading-5 text-white/50">
            Для друзей — например 0%. Заменяет обычную комиссию, скидки лояльности и промокоды на
            все новые заказы.
          </p>
          <div className="mt-3 flex gap-2">
            <div className="relative min-w-0 flex-1">
              <input
                inputMode="decimal"
                value={commission}
                onChange={(e) => setCommission(e.target.value.replace(/[^\d.,]/g, ''))}
                placeholder="обычная"
                className="h-11 w-full rounded-[14px] border border-white/10 bg-white/5 pl-3 pr-8 text-sm text-white outline-none placeholder:text-white/30 focus:border-[var(--accent)]"
              />
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-white/40">
                %
              </span>
            </div>
            <button
              type="button"
              disabled={savingCommission || commission.trim() === ''}
              onClick={() => saveCommission(Number(commission.replace(',', '.')))}
              className="h-11 shrink-0 rounded-[14px] bg-[var(--accent)] px-4 text-sm font-semibold text-slate-950 disabled:opacity-40"
            >
              Сохранить
            </button>
            {user.commissionPercent !== null ? (
              <button
                type="button"
                disabled={savingCommission}
                onClick={() => saveCommission(null)}
                className="h-11 shrink-0 rounded-[14px] border border-white/10 px-3 text-sm text-white/70 disabled:opacity-40"
              >
                Сбросить
              </button>
            ) : null}
          </div>
          {commissionNote ? <p className="mt-2 text-xs text-white/60">{commissionNote}</p> : null}
        </SectionCard>
      ) : null}

      {/* Export button */}
      {user.ordersCount > 0 ? (
        <button
          type="button"
          onClick={handleExport}
          disabled={exporting}
          className="w-full rounded-[18px] bg-[var(--accent)] px-4 py-3 text-sm font-semibold text-slate-950 transition disabled:opacity-50"
        >
          {exporting ? 'Экспорт...' : 'Скачать Excel (заказы клиента)'}
        </button>
      ) : null}

      {/* Orders */}
      <SectionCard>
        <h3 className="mb-3 text-sm font-semibold text-white">Заказы ({user.orders.length})</h3>

        {user.orders.length === 0 ? (
          <p className="py-4 text-center text-sm text-white/40">У клиента нет заказов</p>
        ) : (
          <div className="space-y-3">
            {user.orders.map((order) => {
              const statusLabel = ORDER_STATUS_LABELS[order.status as OrderStatus] ?? order.status;
              const statusColor =
                STATUS_COLORS[order.status] ?? 'bg-white/10 text-white border-white/20';

              return (
                <Link key={order.id} href={`/admin/orders/${order.id}`}>
                  <div className="rounded-xl border border-white/5 bg-white/[0.02] p-3 transition hover:border-white/15">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-bold text-white">{order.orderNumber}</span>
                          <span
                            className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${statusColor}`}
                          >
                            {statusLabel}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-white/50">
                          {new Date(order.createdAt).toLocaleDateString('ru-RU')}
                          {' · '}
                          {order.itemsCount}{' '}
                          {order.itemsCount === 1
                            ? 'товар'
                            : order.itemsCount < 5
                              ? 'товара'
                              : 'товаров'}
                        </p>
                        <p className="mt-0.5 truncate text-xs text-white/40">
                          {order.previewTitle}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-sm font-semibold text-white">${order.totalUsd}</p>
                        {order.trackCode ? (
                          <p className="mt-0.5 text-[10px] text-emerald-300">{order.trackCode}</p>
                        ) : null}
                      </div>
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </SectionCard>
    </PageSection>
  );
}
