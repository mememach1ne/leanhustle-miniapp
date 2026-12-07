import { Inject, Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { OrderStatus } from '@prisma/client';

import { PrismaService } from '../../../prisma/prisma.service';
import { detectBrand } from '../data/catalog-brands';
import { detectAudience, detectItemType } from '../data/catalog-item-type';

/** How much one signal says about taste. */
const WEIGHT = { order: 5, cart: 3, photo: 2, search: 1.5, view: 1 } as const;
/** A signal counts half after this many days. */
const HALF_LIFE_DAYS = { order: 120, cart: 30, event: 21 } as const;
const EVENTS_KEEP_DAYS = 90;
const PROFILE_TTL_MS = 2 * 60 * 1000;
/** The same card opened again within this time is one view. */
const VIEW_DEDUPE_MS = 30 * 60 * 1000;

/** A client's taste: weights 0..1 (1 = the strongest), budget, how sure we are. */
export interface Taste {
  brands: Map<string, number>;
  types: Map<string, number>;
  audience: Map<string, number>;
  /** ln(USD) centre and spread of the budget, null = unknown. */
  priceMu: number | null;
  priceSigma: number;
  /** 0 = nothing known (new client), 1 = plenty of signals. */
  strength: number;
  /** Already bought — not shown again. */
  bought: Set<string>;
}

interface Signal {
  weight: number;
  brand: string | null;
  type: string | null;
  audience: string | null;
  priceUsd: number | null;
}

/**
 * Learns what a client likes for the «Для вас» feed: orders, cart, opened
 * cards, searches (text and photo). Events live in user_product_events for
 * 90 days; orders and cart are read from their own tables.
 */
@Injectable()
export class UserTasteService {
  private readonly logger = new Logger(UserTasteService.name);
  private readonly profiles = new Map<string, { at: number; taste: Taste }>();
  private readonly lastViews = new Map<string, number>();

  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  /** A card was opened (shop, link in the calculator). */
  recordView(userId: string, product: { dwSpuId?: string | null; title?: string | null }): void {
    const spuId = product.dwSpuId && /^\d+$/.test(product.dwSpuId) ? product.dwSpuId : null;
    if (!spuId) return;
    const key = `${userId}:${spuId}`;
    const last = this.lastViews.get(key);
    if (last && Date.now() - last < VIEW_DEDUPE_MS) return;
    this.lastViews.set(key, Date.now());
    if (this.lastViews.size > 20_000) this.lastViews.clear();
    void this.saveView(userId, spuId, product.title ?? '').catch((error) =>
      this.logger.debug(`View not saved: ${error instanceof Error ? error.message : error}`),
    );
  }

  private async saveView(userId: string, spuId: string, title: string): Promise<void> {
    const row = await this.prisma.catalogProduct.findUnique({
      where: { spuId },
      select: { brand: true, itemType: true, audience: true, priceUsd: true, title: true },
    });
    const name = row?.title ?? title;
    await this.prisma.userProductEvent.create({
      data: {
        userId,
        kind: 'view',
        spuId,
        brand: row?.brand ?? detectBrand(name),
        itemType: row?.itemType ?? detectItemType(name),
        audience: row?.audience ?? detectAudience(name),
        priceUsd: row?.priceUsd ?? null,
      },
    });
    this.profiles.delete(userId);
  }

  /** A finished search (text with its understood brand/type, or a photo). */
  recordSearch(
    userId: string,
    kind: 'search' | 'photo',
    data: { query: string; brand: string | null; itemType: string | null },
  ): void {
    if (!data.brand && !data.itemType) return;
    void this.prisma.userProductEvent
      .create({
        data: {
          userId,
          kind,
          brand: data.brand,
          itemType: data.itemType,
          query: data.query.slice(0, 200),
        },
      })
      .then(() => this.profiles.delete(userId))
      .catch((error) =>
        this.logger.debug(`Search not saved: ${error instanceof Error ? error.message : error}`),
      );
  }

  async profile(userId: string): Promise<Taste> {
    const cached = this.profiles.get(userId);
    if (cached && Date.now() - cached.at < PROFILE_TTL_MS) return cached.taste;
    const taste = await this.build(userId);
    this.profiles.set(userId, { at: Date.now(), taste });
    if (this.profiles.size > 5000) this.profiles.clear();
    return taste;
  }

  private async build(userId: string): Promise<Taste> {
    const now = Date.now();
    const decay = (at: Date, halfLifeDays: number) =>
      Math.pow(0.5, (now - at.getTime()) / (halfLifeDays * 86_400_000));
    const since = new Date(now - EVENTS_KEEP_DAYS * 86_400_000);

    const [orderItems, cartItems, events] = await Promise.all([
      this.prisma.orderItem.findMany({
        where: {
          order: {
            userId,
            status: { not: OrderStatus.CANCELLED },
            createdAt: { gt: new Date(now - 365 * 86_400_000) },
          },
        },
        select: {
          dwSpuId: true,
          productTitle: true,
          totalUsd: true,
          order: { select: { createdAt: true } },
        },
        take: 200,
      }),
      this.prisma.cartItem.findMany({
        where: { cart: { userId } },
        select: { dwSpuId: true, productTitle: true, totalUsd: true, createdAt: true },
        take: 100,
      }),
      this.prisma.userProductEvent.findMany({
        where: { userId, createdAt: { gt: since } },
        orderBy: { createdAt: 'desc' },
        take: 400,
      }),
    ]);

    const signals: Signal[] = [];
    const fromTitle = (title: string, weight: number, priceUsd: number | null): Signal => ({
      weight,
      brand: detectBrand(title),
      type: detectItemType(title),
      audience: detectAudience(title),
      priceUsd: priceUsd && priceUsd > 0 ? priceUsd : null,
    });
    for (const item of orderItems) {
      signals.push(
        fromTitle(
          item.productTitle,
          WEIGHT.order * decay(item.order.createdAt, HALF_LIFE_DAYS.order),
          Number(item.totalUsd),
        ),
      );
    }
    for (const item of cartItems) {
      signals.push(
        fromTitle(
          item.productTitle,
          WEIGHT.cart * decay(item.createdAt, HALF_LIFE_DAYS.cart),
          Number(item.totalUsd),
        ),
      );
    }
    for (const e of events) {
      const kind = e.kind as 'view' | 'search' | 'photo';
      signals.push({
        weight: (WEIGHT[kind] ?? 1) * decay(e.createdAt, HALF_LIFE_DAYS.event),
        brand: e.brand,
        type: e.itemType,
        audience: e.audience,
        priceUsd: e.priceUsd ? Number(e.priceUsd) : null,
      });
    }

    const brands = new Map<string, number>();
    const types = new Map<string, number>();
    const audience = new Map<string, number>();
    let total = 0;
    let pw = 0;
    let pSum = 0;
    let pSq = 0;
    for (const s of signals) {
      if (s.weight <= 0) continue;
      total += s.weight;
      if (s.brand) brands.set(s.brand, (brands.get(s.brand) ?? 0) + s.weight);
      if (s.type) types.set(s.type, (types.get(s.type) ?? 0) + s.weight);
      if (s.audience && s.audience !== 'unisex')
        audience.set(s.audience, (audience.get(s.audience) ?? 0) + s.weight);
      if (s.priceUsd) {
        const l = Math.log(s.priceUsd);
        pw += s.weight;
        pSum += s.weight * l;
        pSq += s.weight * l * l;
      }
    }

    const priceMu = pw > 0 ? pSum / pw : null;
    const variance = pw > 0 ? Math.max(0, pSq / pw - (pSum / pw) ** 2) : 0;
    return {
      brands: normalize(brands, 10),
      types: normalize(types, 6),
      audience: normalize(audience, 3),
      priceMu,
      priceSigma: Math.min(1.2, Math.max(0.45, Math.sqrt(variance) + 0.25)),
      strength: Math.min(1, total / 8),
      bought: new Set(orderItems.map((i) => i.dwSpuId)),
    };
  }

  /** Old events go away. */
  @Cron('20 4 * * *')
  async cleanup(): Promise<void> {
    const { count } = await this.prisma.userProductEvent.deleteMany({
      where: { createdAt: { lt: new Date(Date.now() - EVENTS_KEEP_DAYS * 86_400_000) } },
    });
    if (count)
      this.logger.log(`Taste events: removed ${count} older than ${EVENTS_KEEP_DAYS} days`);
  }

  /** Cards saved before item types existed get theirs once. */
  async backfillCatalogTypes(): Promise<void> {
    const rows = await this.prisma.catalogProduct.findMany({
      where: { itemType: null, audience: null },
      select: { spuId: true, title: true },
    });
    if (!rows.length) return;
    const groups = new Map<string, string[]>();
    for (const r of rows) {
      const key = `${detectItemType(r.title) ?? ''}|${detectAudience(r.title) ?? ''}`;
      if (key === '|') continue;
      const list = groups.get(key) ?? [];
      list.push(r.spuId);
      groups.set(key, list);
    }
    let set = 0;
    for (const [key, ids] of groups) {
      const [itemType, audience] = key.split('|');
      for (let i = 0; i < ids.length; i += 1000) {
        const chunk = ids.slice(i, i + 1000);
        await this.prisma.catalogProduct.updateMany({
          where: { spuId: { in: chunk } },
          data: { itemType: itemType || null, audience: audience || null },
        });
        set += chunk.length;
      }
    }
    this.logger.log(`Item types: ${set} of ${rows.length} cards`);
  }
}

function normalize(map: Map<string, number>, keep: number): Map<string, number> {
  const top = [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, keep);
  const max = top[0]?.[1] ?? 0;
  return new Map(max > 0 ? top.map(([k, v]) => [k, v / max]) : []);
}
