import type { CatalogListResponse } from '@lean-poizon/shared';
import { Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';

import { PrismaService } from '../../../prisma/prisma.service';
import { mapCatalogProduct } from '../catalog-product.mapper';
import { UserTasteService } from './user-taste.service';

/** One feed (per client per shop opening) is this long — 40 pages of 30. */
const FEED_LENGTH = 1200;
const POOL_TTL_MS = 15 * 60 * 1000;
const FEEDS_KEEP = 400;
const GIFT_TYPES = new Set(['bag', 'cap', 'accessory', 'beauty', 'hoodie', 'top']);

interface PoolItem {
  spuId: string;
  brand: string | null;
  type: string | null;
  audience: string | null;
  logPrice: number;
  pop: number;
  inTop: boolean;
  /** New Year thing (from the title): label for the card + how much to lift it. */
  /** Seasonal pick (from the title): New Year edition or a winter one. */
  festive: { kind: 'ny' | 'winter'; boost: number } | null;
}

/** What makes a card a New Year one — first match wins. */
/** What makes a card a New Year one / a winter one — first match wins. */
const FESTIVE: Array<{ re: RegExp; kind: 'ny' | 'winter'; boost: number }> = [
  {
    re: /year of the horse|horse year|\bhorse\b.*\b(cny|new year)|\b(cny|lunar|new year)\b.*\bhorse\b/i,
    kind: 'ny',
    boost: 0.9,
  },
  { re: /christmas|\bxmas\b|\bsanta\b|reindeer/i, kind: 'ny', boost: 0.6 },
  {
    re: /chinese new year|lunar new year|\bcny\b|year of the (dragon|snake|rabbit|tiger|ox)/i,
    kind: 'ny',
    boost: 0.35,
  },
  { re: /gift (box|set)|\bgift\b.*\bset\b/i, kind: 'ny', boost: 0.45 },
  { re: /snowflake/i, kind: 'ny', boost: 0.2 },
  // Winter editions: Nike Acclimate / Winterized, Gore-Tex, snow boots, «Winter» down jackets…
  { re: /acclimate|winteri[sz]ed/i, kind: 'winter', boost: 0.6 },
  {
    re: /\bwinter\b|gore-?tex|snow boots?|fleece-lined|sherpa|\bplush\b|thermal/i,
    kind: 'winter',
    boost: 0.3,
  },
];

function festiveOf(title: string): { kind: 'ny' | 'winter'; boost: number } | null {
  for (const f of FESTIVE) if (f.re.test(title)) return { kind: f.kind, boost: f.boost };
  return null;
}

/**
 * «Для вас» — the shop's opening feed, new on every opening and different
 * for every client. Each card gets a score from popularity, the client's
 * taste (brands, kinds of things, men/women, budget — UserTasteService) and
 * a seeded random part; two of every three cards come from the taste-ranked
 * list, one from a «fresh» list (popular things of any kind), so the feed
 * doesn't close in on one brand. Then no brand twice in a row, at most 3 of
 * a brand per 10 cards, at most 4 of one kind per 10 and never 3 in a row. Already bought
 * things are left out, children's things only for those who look at them.
 *
 * The order is built once per (client, seed) — the shop sends a new seed on
 * each opening — and kept in memory, so pages never repeat or skip cards.
 */
@Injectable()
export class CatalogFeedService implements OnModuleInit {
  private readonly logger = new Logger(CatalogFeedService.name);
  private pool: { at: number; items: PoolItem[] } | null = null;
  private poolLoading: Promise<PoolItem[]> | null = null;
  private readonly feeds = new Map<string, { at: number; ids: string[] }>();

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(UserTasteService) private readonly taste: UserTasteService,
  ) {}

  onModuleInit(): void {
    void this.taste
      .backfillCatalogTypes()
      .catch((error) =>
        this.logger.warn(
          `Item type backfill failed: ${error instanceof Error ? error.message : error}`,
        ),
      );
  }

  async page(
    userId: string,
    seed: string,
    pageInput: number,
    limitInput: number,
  ): Promise<CatalogListResponse> {
    const page = Math.max(1, Number(pageInput) || 1);
    const limit = Math.min(60, Math.max(1, Number(limitInput) || 30));
    const key = `${userId}:${seed}`;
    let feed = this.feeds.get(key);
    if (!feed) {
      // Saved order for this seed (survives reloads and api restarts).
      const saved = await this.prisma.userFeed.findUnique({ where: { userId } });
      if (saved && saved.seed === seed && saved.ids.length) {
        feed = { at: saved.createdAt.getTime(), ids: saved.ids };
      } else {
        const started = Date.now();
        const ids = await this.build(userId, seed);
        feed = { at: Date.now(), ids };
        await this.prisma.userFeed.upsert({
          where: { userId },
          create: { userId, seed, ids },
          update: { seed, ids, createdAt: new Date() },
        });
        this.logger.debug(`Feed for ${userId}: ${ids.length} cards, ${Date.now() - started} ms`);
      }
      this.feeds.set(key, feed);
      if (this.feeds.size > FEEDS_KEEP) {
        const oldest = this.feeds.keys().next().value;
        if (oldest) this.feeds.delete(oldest);
      }
    }

    const slice = feed.ids.slice((page - 1) * limit, page * limit);
    const rows = slice.length
      ? await this.prisma.catalogProduct.findMany({ where: { spuId: { in: slice } } })
      : [];
    const byId = new Map(rows.map((r) => [r.spuId, r]));
    const items = slice
      .map((id) => byId.get(id))
      .filter((r): r is NonNullable<typeof r> => Boolean(r))
      .map(mapCatalogProduct);
    return {
      items,
      page,
      limit,
      total: feed.ids.length,
      hasMore: page * limit < feed.ids.length,
    };
  }

  private async build(userId: string, seed: string): Promise<string[]> {
    const [pool, taste] = await Promise.all([this.loadPool(), this.taste.profile(userId)]);
    const s = taste.strength;
    const kidsOk = (taste.audience.get('kids') ?? 0) >= 0.3;
    const knowsAudience = taste.audience.size > 0;

    const fit = (item: PoolItem): number => {
      let penalty = 0;
      if (item.audience === 'kids' && !kidsOk) penalty += 1.2;
      if (knowsAudience && (item.audience === 'men' || item.audience === 'women')) {
        penalty += (1 - (taste.audience.get(item.audience) ?? 0)) * 0.6 * s;
      }
      return penalty;
    };

    const scored = pool
      .filter((item) => !taste.bought.has(item.spuId))
      .map((item) => {
        const penalty = fit(item);
        const fresh =
          0.8 * item.pop + 1.6 * rand(seed, item.spuId) + (item.inTop ? 0.2 : 0) - penalty;
        let personal = fresh;
        if (s > 0) {
          const b = item.brand ? (taste.brands.get(item.brand) ?? 0) : 0;
          const t = item.type ? (taste.types.get(item.type) ?? 0) : 0;
          const p =
            taste.priceMu === null
              ? 0
              : Math.exp(-((item.logPrice - taste.priceMu) ** 2) / (2 * taste.priceSigma ** 2));
          personal =
            0.6 * item.pop +
            0.9 * rand(item.spuId, seed) +
            s * (1.3 * b + 0.9 * t + 0.5 * p) -
            penalty;
        }
        return { item, fresh, personal };
      });

    let merged: PoolItem[];
    if (s === 0) {
      merged = scored.sort((a, b) => b.fresh - a.fresh).map((x) => x.item);
    } else {
      const personal = [...scored].sort((a, b) => b.personal - a.personal).map((x) => x.item);
      const fresh = [...scored].sort((a, b) => b.fresh - a.fresh).map((x) => x.item);
      merged = interleave(personal, fresh, FEED_LENGTH + 200);
    }
    return spread(merged.slice(0, FEED_LENGTH + 200))
      .slice(0, FEED_LENGTH)
      .map((i) => i.spuId);
  }

  /**
   * «Новогодние находки» (New Year rail): Christmas editions, Year of the
   * Horse / Chinese New Year collections, gift sets, in turn with winter
   * editions (Acclimate, Winterized, Gore-Tex, snow boots, winter down) — no labels.
   * Leans to the client's brands, different on every opening; filled up
   * with usual gift things (bags, caps, accessories) if there are few.
   */
  async gifts(userId: string, seed: string, limit = 20): Promise<CatalogListResponse> {
    // Saved with the feed for this seed — the same picks until «Обновить».
    const saved = await this.prisma.userFeed.findUnique({ where: { userId } });
    let ids: string[];
    if (saved && saved.giftSeed === seed && saved.giftIds.length) {
      ids = saved.giftIds;
    } else {
      ids = await this.pickGifts(userId, seed, limit);
      await this.prisma.userFeed.upsert({
        where: { userId },
        create: { userId, seed, giftSeed: seed, giftIds: ids },
        update: { giftSeed: seed, giftIds: ids },
      });
    }
    const rows = await this.prisma.catalogProduct.findMany({ where: { spuId: { in: ids } } });
    const byId = new Map(rows.map((r) => [r.spuId, r]));
    const items = ids
      .map((id) => byId.get(id))
      .filter((r): r is NonNullable<typeof r> => Boolean(r))
      .map(mapCatalogProduct);
    return { items, page: 1, limit, total: items.length, hasMore: false };
  }

  private async pickGifts(userId: string, seed: string, limit: number): Promise<string[]> {
    const [pool, taste] = await Promise.all([this.loadPool(), this.taste.profile(userId)]);
    const kidsOk = (taste.audience.get('kids') ?? 0) >= 0.3;
    const usable = (item: PoolItem) =>
      (item.audience !== 'kids' || kidsOk) &&
      !taste.bought.has(item.spuId) &&
      item.logPrice <= Math.log(500);
    const brandLift = (item: PoolItem) =>
      taste.strength * 0.8 * (item.brand ? (taste.brands.get(item.brand) ?? 0) : 0);

    const ranked = (kind: 'ny' | 'winter') =>
      pool
        .filter((item) => item.festive?.kind === kind && usable(item))
        .map((item) => ({
          item,
          score:
            0.5 * item.pop +
            1.2 * rand(`ny${seed}`, item.spuId) +
            (item.festive?.boost ?? 0) +
            brandLift(item),
        }))
        .sort((a, b) => b.score - a.score)
        .map((x) => x.item);
    // New Year and winter things in turn.
    const ny = ranked('ny');
    const winter = ranked('winter');
    const festive: PoolItem[] = [];
    for (let i = 0; festive.length < 600 && (i < ny.length || i < winter.length); i++) {
      if (i < ny.length) festive.push(ny[i]);
      if (i < winter.length) festive.push(winter[i]);
    }
    // By taste (favourite brands come more often); only no brand twice in a row.
    // …but one brand family (Jordan is Nike) at most ~a third of the row.
    const cap = Math.max(2, Math.ceil(limit * 0.35));
    const perFamily = new Map<string, number>();
    const capped = festive.filter((item) => {
      const fam = item.brand === 'Jordan' ? 'Nike' : (item.brand ?? '');
      const n = perFamily.get(fam) ?? 0;
      if (n >= cap) return false;
      perFamily.set(fam, n + 1);
      return true;
    });
    let picked = spread(capped.slice(0, limit * 3)).slice(0, limit);
    if (picked.length < 12) {
      const have = new Set(picked.map((i) => i.spuId));
      const extra = pool
        .filter(
          (item) =>
            !have.has(item.spuId) &&
            item.type !== null &&
            GIFT_TYPES.has(item.type) &&
            item.logPrice <= Math.log(150) &&
            usable(item),
        )
        .map((item) => ({
          item,
          score: 0.9 * item.pop + 1.4 * rand(`gift${seed}`, item.spuId) + brandLift(item),
        }))
        .sort((a, b) => b.score - a.score)
        .slice(0, limit)
        .map((x) => x.item);
      picked = [...picked, ...extra].slice(0, limit);
    }

    return picked.map((i) => i.spuId);
  }

  /** Every branded, priced card (compact), refreshed every 15 minutes. */
  private async loadPool(): Promise<PoolItem[]> {
    if (this.pool && Date.now() - this.pool.at < POOL_TTL_MS) return this.pool.items;
    if (!this.poolLoading) {
      this.poolLoading = this.prisma.catalogProduct
        .findMany({
          where: { isActive: true, brand: { not: null }, priceUsd: { gt: 0 } },
          select: {
            spuId: true,
            brand: true,
            itemType: true,
            audience: true,
            priceUsd: true,
            soldRank: true,
            popularityOrder: true,
            title: true,
          },
        })
        .then((rows) => {
          const items = rows.map((r) => ({
            spuId: r.spuId,
            brand: r.brand,
            type: r.itemType,
            audience: r.audience,
            logPrice: Math.log(Math.max(1, Number(r.priceUsd))),
            pop: Math.min(1, Math.log1p(Math.max(0, r.soldRank)) / Math.log(200_000)),
            inTop: r.popularityOrder !== null,
            festive: festiveOf(r.title),
          }));
          this.pool = { at: Date.now(), items };
          return items;
        })
        .finally(() => {
          this.poolLoading = null;
        });
    }
    return this.poolLoading;
  }
}

/** Seeded 0..1 per card (FNV-1a). */
function rand(a: string, b: string): number {
  let h = 0x811c9dc5;
  const s = `${a}|${b}`;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0) / 4294967296;
}

/** Two from the taste list, one fresh, no duplicates. */
function interleave(personal: PoolItem[], fresh: PoolItem[], length: number): PoolItem[] {
  const out: PoolItem[] = [];
  const used = new Set<string>();
  const cursor = { personal: 0, fresh: 0 };
  const next = (name: 'personal' | 'fresh'): PoolItem | null => {
    const list = name === 'personal' ? personal : fresh;
    while (cursor[name] < list.length) {
      const item = list[cursor[name]++];
      if (!used.has(item.spuId)) return item;
    }
    return null;
  };
  while (out.length < length) {
    const first = out.length % 3 === 2 ? 'fresh' : 'personal';
    const item = next(first) ?? next(first === 'fresh' ? 'personal' : 'fresh');
    if (!item) break;
    used.add(item.spuId);
    out.push(item);
  }
  return out;
}

/** No brand twice in a row, ≤ 3 of a brand and ≤ 4 of a kind per 10 cards, no 3 of a kind in a row. */
function spread(items: PoolItem[]): PoolItem[] {
  const queue = [...items];
  const out: PoolItem[] = [];
  while (queue.length) {
    let pick = 0;
    for (let i = 0; i < Math.min(40, queue.length); i++) {
      const c = queue[i];
      const last = out[out.length - 1];
      const prev = out[out.length - 2];
      const recent = out.slice(-10);
      const sameBrandRecent = c.brand ? recent.filter((x) => x.brand === c.brand).length : 0;
      const brandOk = !c.brand || (c.brand !== last?.brand && sameBrandRecent < 3);
      const typeOk =
        !c.type ||
        (!(last?.type === c.type && prev?.type === c.type) &&
          recent.filter((x) => x.type === c.type).length < 4);
      if (brandOk && typeOk) {
        pick = i;
        break;
      }
    }
    out.push(queue.splice(pick, 1)[0]);
  }
  return out;
}
