'use client';

import type { OrderTrackingDto } from '@lean-poizon/shared';
import { ORDER_MARKETPLACE_TITLE, OrderStatus } from '@lean-poizon/shared';
import { useParams, useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';

import { CryptoPaymentPanel } from '../../../../../components/ui/crypto-payment-panel';
import { EmptyState } from '../../../../../components/ui/empty-state';
import { FeedbackMessage } from '../../../../../components/ui/feedback-message';
import { LockIcon } from '../../../../../components/ui/icons';
import { InfoRow } from '../../../../../components/ui/info-row';
import { MarketplaceLogo } from '../../../../../components/ui/marketplace-logo';
import { OrderProgress } from '../../../../../components/ui/order-progress';
import { PageSection } from '../../../../../components/ui/page-section';
import { ProductMiniCard } from '../../../../../components/ui/product-mini-card';
import { SectionCard } from '../../../../../components/ui/section-card';
import { ProductCardSkeleton, Skeleton } from '../../../../../components/ui/skeleton';
import { StatusBadge } from '../../../../../components/ui/status-badge';
import { ordersApi } from '../../../../../lib/api-client';
import { extractAxiosMessage } from '../../../../../lib/error-utils';
import { getTelegramWebApp, hapticImpact, hapticNotification } from '../../../../../lib/telegram-web-app';
import { useAuthStore } from '../../../../../store/auth-store';
import { useCalculatorStore } from '../../../../../store/calculator-store';
import { useOrdersStore } from '../../../../../store/orders-store';

const formatRub = (value: number) =>
  `${new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 }).format(value)} ₽`;

/** «Waiting for the delivery payment» survives reopening the order (per device). */
const PAY_WAIT_KEY = (orderId: string) => `lh:delivery-pay-wait:${orderId}`;
const PAY_WAIT_TTL_MS = 24 * 60 * 60 * 1000;
const readPayWait = (orderId: string): boolean => {
  try {
    const at = Number(localStorage.getItem(PAY_WAIT_KEY(orderId)));
    return Number.isFinite(at) && at > 0 && Date.now() - at < PAY_WAIT_TTL_MS;
  } catch {
    return false;
  }
};
const writePayWait = (orderId: string, on: boolean) => {
  try {
    if (on) localStorage.setItem(PAY_WAIT_KEY(orderId), String(Date.now()));
    else localStorage.removeItem(PAY_WAIT_KEY(orderId));
  } catch {
    // storage unavailable — the state just won't survive a reload
  }
};

const formatDate = (value: string) =>
  new Intl.DateTimeFormat('ru-RU', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value));

export default function OrderDetailsPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const orderId = params.id;
  const authStatus = useAuthStore((state) => state.status);
  const order = useOrdersStore((state) => state.currentOrder);
  const isLoadingDetails = useOrdersStore((state) => state.isLoadingDetails);
  const error = useOrdersStore((state) => state.error);
  const setDetailsLoading = useOrdersStore((state) => state.setDetailsLoading);
  const setCurrentOrder = useOrdersStore((state) => state.setCurrentOrder);
  const setError = useOrdersStore((state) => state.setError);
  const setLink = useCalculatorStore((state) => state.setLink);
  const [trackCopied, setTrackCopied] = useState(false);
  const [isCancelling, setIsCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [isOpeningPayment, setIsOpeningPayment] = useState(false);
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const [awaitingPayment, setAwaitingPayment] = useState(false);
  const [tracking, setTracking] = useState<OrderTrackingDto | null>(null);
  const orderStatus = order?.id === orderId ? order.status : null;

  // Parcel tracking (RAKETA) — refreshed when the order status changes.
  useEffect(() => {
    if (!orderId || !orderStatus) return;
    let cancelled = false;
    ordersApi
      .getTracking(orderId)
      .then((data) => {
        if (!cancelled) setTracking(data);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [orderId, orderStatus]);
  const orderLoaded = order?.id === orderId;
  const deliveryPaymentOpen = Boolean(order?.deliveryPayment);

  useEffect(() => {
    if (orderId) setAwaitingPayment(readPayWait(orderId));
  }, [orderId]);

  // While waiting: quietly refresh the order so it flips to «Доставка оплачена» by itself.
  useEffect(() => {
    if (!orderId || !orderLoaded) return;
    if (!deliveryPaymentOpen) {
      if (awaitingPayment) {
        writePayWait(orderId, false);
        setAwaitingPayment(false);
      }
      return;
    }
    if (!awaitingPayment) return;
    const timer = setInterval(() => {
      ordersApi
        .getOrderById(orderId)
        .then((fresh) => {
          if (!fresh.deliveryPayment) hapticNotification('success');
          setCurrentOrder(fresh);
        })
        .catch(() => undefined);
    }, 20_000);
    return () => clearInterval(timer);
  }, [orderId, orderLoaded, awaitingPayment, deliveryPaymentOpen, setCurrentOrder]);

  const handlePayDelivery = async () => {
    if (!order) return;
    setIsOpeningPayment(true);
    setPaymentError(null);
    try {
      const { url } = await ordersApi.getDeliveryPaymentLink(order.id);
      hapticImpact('medium');
      writePayWait(order.id, true);
      setAwaitingPayment(true);
      const webApp = getTelegramWebApp();
      if (webApp?.openLink) webApp.openLink(url);
      else window.location.href = url;
    } catch (err) {
      setPaymentError(extractAxiosMessage(err) ?? 'Не удалось открыть оплату. Попробуйте ещё раз.');
      hapticNotification('error');
    } finally {
      setIsOpeningPayment(false);
    }
  };

  const canCancel =
    order?.status === OrderStatus.CREATED ||
    order?.status === OrderStatus.PAYMENT_PENDING;

  const handleCancelOrder = async () => {
    if (!order) return;
    const confirmed = window.confirm(
      'Отменить заказ? После отмены восстановить его будет нельзя — но можно создать новый.',
    );
    if (!confirmed) return;

    setIsCancelling(true);
    setCancelError(null);
    try {
      const updated = await ordersApi.cancelOrder(order.id);
      setCurrentOrder(updated);
      hapticNotification('success');
    } catch (err) {
      setCancelError(extractAxiosMessage(err) ?? 'Не удалось отменить заказ.');
      hapticNotification('error');
    } finally {
      setIsCancelling(false);
    }
  };

  const handleCopyTrackCode = async (trackCode: string) => {
    try {
      await navigator.clipboard.writeText(trackCode);
      setTrackCopied(true);
      hapticNotification('success');
      setTimeout(() => setTrackCopied(false), 2000);
    } catch {
      hapticNotification('error');
    }
  };

  const handleReorder = () => {
    const firstItemLink = order?.items[0]?.dewuLink;
    if (firstItemLink) {
      setLink(firstItemLink);
      hapticImpact('medium');
      router.push('/calculator');
    }
  };

  const handleBack = useCallback(() => {
    router.push('/profile/orders');
  }, [router]);

  useEffect(() => {
    const webApp = getTelegramWebApp();
    const backButton = webApp?.BackButton;

    if (backButton) {
      backButton.onClick(handleBack);
      backButton.show();
    }

    return () => {
      if (backButton) {
        backButton.offClick(handleBack);
        backButton.hide();
      }
    };
  }, [handleBack]);

  const handleLoadOrder = async () => {
    setDetailsLoading(true);
    setError(null);

    try {
      const response = await ordersApi.getOrderById(orderId);
      setCurrentOrder(response);
    } catch (requestError) {
      setError(
        extractAxiosMessage(requestError) ??
          'Не удалось загрузить детали заказа. Попробуйте позже.',
      );
    }
  };

  useEffect(() => {
    if (authStatus !== 'authenticated') {
      return;
    }

    void handleLoadOrder();
  }, [authStatus, orderId, setCurrentOrder, setDetailsLoading, setError]);

  if (authStatus !== 'authenticated') {
    return (
      <PageSection>
        <EmptyState
          icon={<LockIcon />}
          title="Нужна авторизация"
          description="Детали заказа доступны только авторизованному пользователю."
        />
      </PageSection>
    );
  }

  if (!isLoadingDetails && error) {
    return (
      <PageSection>
        <FeedbackMessage tone="error" onRetry={handleLoadOrder}>{error}</FeedbackMessage>
      </PageSection>
    );
  }

  if (isLoadingDetails || !order || order.id !== orderId) {
    return (
      <PageSection>
        <div className="space-y-4">
          <div className="rounded-[28px] border border-[var(--surface-border)] bg-[var(--surface)] p-5 space-y-4">
            <div className="flex items-start justify-between">
              <div className="space-y-2">
                <Skeleton className="h-3 w-28 rounded-lg" />
                <Skeleton className="h-3 w-20 rounded-lg" />
              </div>
              <Skeleton className="h-6 w-24 rounded-full" />
            </div>
            <Skeleton className="h-10 w-full rounded-[20px]" />
            <div className="space-y-2">
              <Skeleton className="h-3 w-full rounded-lg" />
              <Skeleton className="h-3 w-2/3 rounded-lg" />
              <Skeleton className="h-3 w-1/2 rounded-lg" />
            </div>
          </div>
          <ProductCardSkeleton />
        </div>
      </PageSection>
    );
  }

  return (
    <PageSection className="lg:mx-auto lg:max-w-3xl">
      <button
        type="button"
        onClick={handleBack}
        className="mb-2 text-xs text-[var(--muted)] transition hover:text-white"
      >
        ← Назад к заказам
      </button>

      {error ? <FeedbackMessage tone="error" onRetry={handleLoadOrder}>{error}</FeedbackMessage> : null}

      <SectionCard>
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <MarketplaceLogo marketplace={order.marketplace ?? 'poizon'} className="h-11 w-11 shrink-0" />
            <div className="min-w-0">
              <p className="text-base font-semibold text-white">Заказ {order.orderNumber}</p>
              <p className="mt-0.5 text-xs text-[var(--muted)]">
                {ORDER_MARKETPLACE_TITLE[order.marketplace ?? 'poizon']} · {formatDate(order.createdAt)}
              </p>
            </div>
          </div>
          <StatusBadge status={order.status} trackCode={order.trackCode} />
        </div>

        {order.trackCode ? (
          <button
            type="button"
            onClick={() => handleCopyTrackCode(order.trackCode!)}
            className="mt-4 w-full rounded-[20px] border border-sky-300/20 bg-sky-400/10 px-4 py-3 text-left text-sm text-sky-100 transition active:scale-[0.99]"
          >
            {trackCopied ? (
              <span className="font-semibold">Скопировано!</span>
            ) : (
              <>
                Трек-код: <span className="font-semibold">{order.trackCode}</span>
                <span className="ml-2 text-xs text-sky-200/60">нажмите, чтобы скопировать</span>
              </>
            )}
          </button>
        ) : null}

        <div className="mt-5 space-y-3">
          <InfoRow label="Товаров" value={order.summary.itemsCount} />
          <p className="text-xs text-[var(--muted)]">Выкуп товара (USD)</p>
          {order.subscriberBenefitAmountRub > 0 ? (
            <InfoRow
              label="Сумма до скидки"
              value={`$${order.summary.originalTotalUsd.toFixed(2)}`}
            />
          ) : null}
          <InfoRow label="Итог за товары" value={`$${order.summary.totalUsd.toFixed(2)}`} accent />
          {order.subscriberBenefitAmountRub > 0 ? (
            <InfoRow
              label="Скидка на комиссию"
              value={`$${order.summary.benefitDiscountUsd.toFixed(2)} / ${order.subscriberBenefitAmountRub} ₽`}
            />
          ) : null}
          <div className="border-t border-white/5" />
          <p className="text-xs text-[var(--muted)]">Доставка и пошлина (RUB)</p>
          {order.summary.actualDeliveryRub !== null &&
          order.summary.actualDeliveryRub !== undefined ? (
            <InfoRow
              label="Доставка (факт)"
              value={`${order.summary.actualDeliveryRub} ₽`}
              accent
            />
          ) : (
            <InfoRow
              label="Примерная доставка"
              value={`${order.summary.deliveryRub} ₽`}
            />
          )}
          {order.summary.actualDutyRub !== null &&
          order.summary.actualDutyRub !== undefined ? (
            <InfoRow
              label="Пошлина (факт)"
              value={`${order.summary.actualDutyRub} ₽`}
              accent
            />
          ) : order.summary.dutyRub > 0 ? (
            <InfoRow
              label="Примерная пошлина"
              value={`${order.summary.dutyRub} ₽`}
            />
          ) : null}
          {order.summary.insuranceRub ? (
            <InfoRow
              label="Защита от рисков (1%, с доставкой)"
              value={`${order.summary.insuranceRub} ₽`}
            />
          ) : null}
        </div>
      </SectionCard>

      {order.status === OrderStatus.CREATED ||
      order.status === OrderStatus.PAYMENT_PENDING ? (
        <CryptoPaymentPanel orderId={order.id} onMatched={handleLoadOrder} />
      ) : null}

      {order.deliveryPayment ? (
        <SectionCard>
          <h3 className="text-lg font-semibold text-white">Оплата доставки</h3>
          <p className="mt-2 text-sm text-[var(--muted)]">
            Посылка собрана и взвешена на складе в Китае. После оплаты она сразу отправится в Россию —
            платёж подтвердится автоматически.
          </p>
          <div className="mt-4 space-y-2">
            {order.deliveryPayment.lines.map((line) => (
              <InfoRow key={line.name} label={line.name} value={formatRub(line.amountRub)} />
            ))}
            <InfoRow label="К оплате" value={formatRub(order.deliveryPayment.amountRub)} accent />
          </div>
          {paymentError ? (
            <div className="mt-3">
              <FeedbackMessage tone="error">{paymentError}</FeedbackMessage>
            </div>
          ) : null}
          {awaitingPayment ? (
            <>
              <button
                type="button"
                onClick={handlePayDelivery}
                disabled={isOpeningPayment}
                className="mt-4 flex w-full items-center justify-center gap-2 rounded-[20px] border border-amber-300/30 bg-amber-400/10 px-4 py-3 text-sm font-semibold text-amber-100 transition active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-amber-200/30 border-t-amber-200" />
                {isOpeningPayment ? 'Открываем оплату...' : 'Ожидаем оплату…'}
              </button>
              <p className="mt-2 text-xs leading-5 text-[var(--muted)]">
                Оплата подтвердится автоматически в течение нескольких минут — статус заказа обновится сам. Если
                окно оплаты закрылось или оплата не прошла, нажмите на кнопку ещё раз.
              </p>
            </>
          ) : (
            <button
              type="button"
              onClick={handlePayDelivery}
              disabled={isOpeningPayment}
              className="mt-4 w-full rounded-[20px] bg-emerald-500 px-4 py-3 text-sm font-semibold text-white transition active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isOpeningPayment
                ? 'Открываем оплату...'
                : `Оплатить доставку ${formatRub(order.deliveryPayment.amountRub)}`}
            </button>
          )}
        </SectionCard>
      ) : null}

      {order.delivery ? (
        <SectionCard>
          <h3 className="mb-3 text-sm font-semibold text-white">Данные доставки</h3>
          <div className="space-y-2">
            <InfoRow label="ФИО" value={order.delivery.fullName} />
            {order.delivery.methodTitle ? <InfoRow label="Способ" value={order.delivery.methodTitle} /> : null}
            <InfoRow
              label={order.delivery.kind === 'courier' ? 'Адрес' : 'Пункт выдачи'}
              // The point code «(VRN153)» means nothing to the client.
              value={order.delivery.cdekAddress.replace(/\s*\([A-Za-z0-9_-]+\)\s*$/, '')}
            />
            <InfoRow label="Телефон" value={order.delivery.phone} />
            {order.delivery.daysMin ? (
              <InfoRow
                label="Срок от склада в Китае"
                value={`≈ ${
                  order.delivery.daysMin === order.delivery.daysMax
                    ? order.delivery.daysMin
                    : `${order.delivery.daysMin}–${order.delivery.daysMax}`
                } дн.`}
              />
            ) : null}
            {order.delivery.packaging ? (
              <InfoRow
                label="Доп. упаковка"
                value={order.delivery.packaging === 'box' ? 'Доп. коробка' : 'Обрешётка'}
              />
            ) : null}
          </div>
        </SectionCard>
      ) : null}

      <OrderProgress
        status={order.status}
        createdAt={order.createdAt}
        statusHistory={order.statusHistory}
        tracking={tracking}
      />

      <div className="space-y-4">
        {order.items.map((item) => (
          <ProductMiniCard
            key={item.id}
            image={item.image}
            title={item.title}
            subtitle={`${item.size}${item.version ? ` • ${item.version}` : ''}`}
            deliveryCategory={item.deliveryCategory}
            weightKg={item.estimatedWeightKg}
            action={
              <div className="space-y-2">
                <InfoRow label="Количество" value={item.quantity} />
                <InfoRow
                  label={item.quantity > 1 ? 'Цена за 1 шт' : 'Цена'}
                  value={`$${item.totalUsd.toFixed(2)}`}
                />
                {item.quantity > 1 ? (
                  <InfoRow
                    label="Сумма"
                    value={`$${item.lineTotalUsd.toFixed(2)}`}
                    accent
                  />
                ) : null}
                <InfoRow label="Доставка" value={`${item.lineDeliveryRub} ₽`} />
                {item.lineDutyRub > 0 ? (
                  <InfoRow label="Пошлина" value={`${item.lineDutyRub} ₽`} />
                ) : null}
                {item.photoReport ? (
                  <div className="pt-1">
                    <InfoRow
                      label={item.photoReport.kind === 'individual' ? 'Подробный фотоотчёт' : 'Фотоотчёт'}
                      value={item.photoReport.photos.length ? `${item.photoReport.photos.length} фото` : 'ждём склад'}
                    />
                    {item.photoReport.comment ? (
                      <p className="mt-1 text-[11px] leading-4 text-[var(--muted)]">«{item.photoReport.comment}»</p>
                    ) : null}
                    {item.photoReport.photos.length ? (
                      <div className="mt-2 grid grid-cols-3 gap-1.5">
                        {item.photoReport.photos.map((url) => (
                          <a key={url} href={url} target="_blank" rel="noreferrer" className="block">
                            <img
                              src={url}
                              alt="Фото товара на складе"
                              loading="lazy"
                              className="aspect-square w-full rounded-[10px] bg-white/5 object-cover"
                            />
                          </a>
                        ))}
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </div>
            }
          />
        ))}
      </div>

      {order.items[0]?.dewuLink ? (
        <button
          type="button"
          onClick={handleReorder}
          className="w-full rounded-[20px] border border-white/10 bg-white/5 px-4 py-3 text-sm font-semibold text-white transition active:scale-[0.99]"
        >
          Заказать снова
        </button>
      ) : null}

      {canCancel ? (
        <>
          {cancelError ? <FeedbackMessage tone="error">{cancelError}</FeedbackMessage> : null}
          <button
            type="button"
            onClick={handleCancelOrder}
            disabled={isCancelling}
            className="w-full rounded-[20px] border border-rose-400/30 bg-rose-400/10 px-4 py-3 text-sm font-semibold text-rose-200 transition active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isCancelling ? 'Отменяем...' : 'Отменить заказ'}
          </button>
        </>
      ) : null}
    </PageSection>
  );
}
