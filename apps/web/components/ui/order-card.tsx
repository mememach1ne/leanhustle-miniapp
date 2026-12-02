/* eslint-disable @next/next/no-img-element -- product photos come from marketplace CDNs */
import { ORDER_MARKETPLACE_TITLE, type OrderListItemDto, OrderStatus } from '@lean-poizon/shared';
import Link from 'next/link';

import { getOrderStatusLabel, getOrderStatusTone } from '../../lib/order-status';
import { MarketplaceLogo } from './marketplace-logo';
import { SectionCard } from './section-card';

/** Items shown in the list card; the rest are summed up as «ещё N». */
const MAX_ITEMS = 5;

const dayMonth = (value: string) => {
  const date = new Date(value);
  const sameYear = date.getFullYear() === new Date().getFullYear();
  return new Intl.DateTimeFormat('ru-RU', {
    day: 'numeric',
    month: 'long',
    ...(sameYear ? {} : { year: 'numeric' }),
  }).format(date);
};

const plural = (n: number, one: string, few: string, many: string) => {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 10 || mod100 >= 20)) return few;
  return many;
};

/** «Получен 27 ноября», «В пути · ждём 12 декабря», «Оплатите доставку». */
function headline(order: OrderListItemDto): string {
  switch (order.status) {
    case OrderStatus.DELIVERED:
      return `Получен ${dayMonth(order.statusAt)}`;
    case OrderStatus.CANCELLED:
      return `Отменён ${dayMonth(order.statusAt)}`;
    case OrderStatus.CREATED:
    case OrderStatus.PAYMENT_PENDING:
      return 'Ждёт оплаты';
    case OrderStatus.PAID_AWAITING_PURCHASE:
      return 'Оплачен, выкупаем';
    case OrderStatus.DELIVERY_PAYMENT_PENDING:
      return 'Оплатите доставку';
    case OrderStatus.DUTY_PAYMENT_PENDING:
      return 'Оплатите пошлину';
    default: {
      const label = getOrderStatusLabel(order.status);
      return order.expectedAt ? `${label} · ждём ${dayMonth(order.expectedAt)}` : label;
    }
  }
}

const HEADLINE_TONE = {
  neutral: 'text-white',
  warning: 'text-amber-200',
  success: 'text-white',
  accent: 'text-white',
} as const;

export function OrderCard({ order }: { order: OrderListItemDto }) {
  const tone = order.status === OrderStatus.CANCELLED ? 'neutral' : getOrderStatusTone(order.status);
  const items = order.items?.length
    ? order.items
    : [{ title: order.previewTitle ?? 'Заказ', image: order.previewImage, size: null, quantity: order.itemsCount || 1 }];
  const shown = items.slice(0, MAX_ITEMS);
  const hidden = items.length - shown.length;
  const marketplace = order.marketplace ?? 'poizon';

  return (
    <Link href={`/profile/orders/${order.id}`} className="block">
      <SectionCard
        className={[
          'transition-transform duration-150 active:scale-[0.99]',
          order.status === OrderStatus.CANCELLED ? 'opacity-70' : '',
        ].join(' ')}
      >
        <div className="flex items-center gap-3">
          <MarketplaceLogo marketplace={marketplace} className="h-11 w-11 shrink-0" />
          <div className="min-w-0 flex-1">
            <h3 className={`text-base font-semibold leading-snug ${HEADLINE_TONE[tone]}`}>
              {headline(order)}
            </h3>
            <p className="mt-0.5 truncate text-xs text-[var(--muted)]">
              {order.orderNumber} · {ORDER_MARKETPLACE_TITLE[marketplace]} · от {dayMonth(order.createdAt)}
            </p>
            {order.deliveryPoint ? (
              <p className="truncate text-xs text-[var(--muted)]">{order.deliveryPoint}</p>
            ) : null}
          </div>
          <svg
            viewBox="0 0 24 24"
            aria-hidden
            className="h-5 w-5 shrink-0 text-white/40"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="m9 6 6 6-6 6" />
          </svg>
        </div>

        <ul className="mt-3 divide-y divide-white/10 border-t border-white/10">
          {shown.map((item, index) => (
            <li key={index} className="flex items-center gap-3 py-2.5">
              {item.image ? (
                <img
                  src={item.image}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  className="h-16 w-16 shrink-0 rounded-2xl bg-white object-contain p-1"
                />
              ) : (
                <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-white/5">
                  <MarketplaceLogo marketplace={marketplace} className="h-7 w-7 opacity-60" />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <p className="line-clamp-2 text-sm leading-snug text-white">{item.title}</p>
                {item.size || item.quantity > 1 ? (
                  <p className="mt-0.5 text-xs text-[var(--muted)]">
                    {[item.size ? `Размер ${item.size}` : null, item.quantity > 1 ? `${item.quantity} шт.` : null]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
        {hidden > 0 ? (
          <p className="pt-1 text-xs text-[var(--muted)]">
            и ещё {hidden} {plural(hidden, 'товар', 'товара', 'товаров')}
          </p>
        ) : null}
      </SectionCard>
    </Link>
  );
}
