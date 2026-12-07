import type { CatalogListResponse, CatalogSortKey } from '@lean-poizon/shared';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { type CatalogProduct, Prisma } from '@prisma/client';

import { PrismaService } from '../../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { mapCatalogProduct } from './catalog-product.mapper';
import { detectItemType, SHOP_TYPE_TO_ITEM } from './data/catalog-item-type';
import { CatalogFeedService } from './services/catalog-feed.service';
import { CatalogQueryService } from './services/catalog-query.service';
import { CatalogSyncService } from './services/catalog-sync.service';
import { UserTasteService } from './services/user-taste.service';

/** Fewer local results than this → Poizon is searched too. */
const LIVE_SEARCH_BELOW = 12;
const LIVE_REPEAT_MS = 3 * 24 * 60 * 60 * 1000;
/** Poizon is asked only once the client has stopped typing this long (no searches for «пухо»). */
const LIVE_SETTLE_MS = 2500;

/** The shop's category dropdown (CATALOG_TYPE_OPTIONS) → words in English titles. */
const TYPE_FILTER_ALTS: Record<string, string[]> = {
  Sneakers: ['sneaker', 'shoes', 'trainer'],
  Jacket: ['jacket', 'coat', 'windbreaker', 'parka', 'puffer'],
  Hoodie: ['hoodie', 'hooded', 'sweatshirt'],
  'T-Shirt': ['t-shirt', 'tee', 'short sleeve'],
  Pants: ['pants', 'trousers', 'sweatpants', 'jeans'],
  Shorts: ['shorts'],
  Bag: ['bag', 'tote'],
  Backpack: ['backpack'],
  Cap: ['cap', 'hat', 'beanie'],
  Slides: ['slide', 'slipper', 'sandal'],
  Accessories: [
    'wallet',
    'belt',
    'socks',
    'keychain',
    'glasses',
    'scarf',
    'gloves',
    'necklace',
    'bracelet',
    'ring',
  ],
};
const TYPE_ENGINE_WORD: Record<string, string> = {
  Sneakers: 'sneakers',
  Jacket: 'jacket',
  Hoodie: 'hoodie',
  'T-Shirt': 't-shirt',
  Pants: 'pants',
  Shorts: 'shorts',
  Bag: 'bag',
  Backpack: 'backpack',
  Cap: 'cap',
  Slides: 'slides',
  Accessories: 'accessories',
};

const escapeLike = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);
const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

interface RawCatalogRow {
  spu_id: string;
  title: string;
  article: string | null;
  image_url: string;
  price_cny: Prisma.Decimal;
  price_usd: Prisma.Decimal;
  sold_text: string | null;
  sold_rank: number;
}

const fromRaw = (r: RawCatalogRow) =>
  ({
    spuId: r.spu_id,
    title: r.title,
    article: r.article,
    imageUrl: r.image_url,
    priceCny: r.price_cny,
    priceUsd: r.price_usd,
    soldText: r.sold_text,
    soldRank: r.sold_rank,
  }) as unknown as CatalogProduct;

@Injectable()
export class CatalogService {
  private readonly logger = new Logger(CatalogService.name);
  private readonly prisma: PrismaService;
  private readonly catalogSyncService: CatalogSyncService;
  private readonly liveInFlight = new Set<string>();
  private readonly liveDone = new Map<string, number>();
  /** Live search waiting for the client to stop typing — one per client, replaced by its next query. */
  private readonly livePending = new Map<string, { key: string; timer: NodeJS.Timeout }>();
  private readonly tastePending = new Map<string, { query: string; timer: NodeJS.Timeout }>();

  constructor(
    @Inject(PrismaService) prisma: PrismaService,
    @Inject(CatalogSyncService) catalogSyncService: CatalogSyncService,
    @Inject(SettingsService) private readonly settingsService: SettingsService,
    @Inject(CatalogQueryService) private readonly queryService: CatalogQueryService,
    @Inject(CatalogFeedService) private readonly feed: CatalogFeedService,
    @Inject(UserTasteService) private readonly taste: UserTasteService,
  ) {
    this.prisma = prisma;
    this.catalogSyncService = catalogSyncService;
  }

  /**
   * Reads the "Популярное" shelf straight from CatalogProduct — never
   * touches the price engine. CatalogSyncService is the only writer.
   * Restricted to rows with a real popularityOrder (i.e. actually present
   * in the last /catalog feed pass) so keyword-only search results never
   * leak into this tab.
   */
  async list(
    pageInput: number,
    limitInput: number,
    sort: CatalogSortKey,
    userId?: string,
    seed?: string,
  ): Promise<CatalogListResponse> {
    // «Для вас»: the client's own feed, new on each shop opening (seed).
    if (sort === 'best' && userId && seed && /^[a-z0-9]{4,16}$/i.test(seed)) {
      return this.feed.page(userId, seed, pageInput, limitInput);
    }
    // class-transformer's @Transform on the query DTO doesn't fire under
    // tsx/esbuild (no emitDecoratorMetadata → Nest can't resolve the DTO's
    // design:paramtypes, so ValidationPipe treats it as a plain Object and
    // skips transformation) — query.page/limit arrive as raw strings. Coerce
    // defensively here, same pattern as AdminService.getOrders.
    // DTO-level @Min/@Max validation is skipped for the same reason (see
    // above), so also clamp here — a client-supplied limit shouldn't be
    // able to force an unbounded findMany().
    const page = Math.max(1, Number(pageInput) || 1);
    const limit = Math.min(60, Math.max(1, Number(limitInput) || 30));
    const skip = (page - 1) * limit;
    const where: Prisma.CatalogProductWhereInput = {
      isActive: true,
      popularityOrder: { not: null },
    };
    const orderBy = this.resolveOrderBy(sort, 'popularityOrder');

    const [rows, total] = await Promise.all([
      this.prisma.catalogProduct.findMany({ where, orderBy, skip, take: limit }),
      this.prisma.catalogProduct.count({ where }),
    ]);

    const items = rows.map(mapCatalogProduct);

    return {
      items,
      page,
      limit,
      total,
      hasMore: skip + items.length < total,
    };
  }

  /**
   * Shop search over the WHOLE catalog (not just rows tagged with the exact
   * keyword): the query is understood first (Russian words, brands typed in
   * Russian, colours, «до 10000», articles — CatalogQueryService), then
   * matched against title + article + brand with a trigram index. When our
   * catalog has little for it, Poizon itself is searched in the background
   * with the English query and the response says `searching: true` — the
   * shop asks again a few seconds later and gets the new cards.
   */
  async search(
    brand: string | undefined,
    type: string | undefined,
    q: string | undefined,
    sort: CatalogSortKey,
    pageInput: number,
    limitInput: number,
    clientId?: string,
  ): Promise<CatalogListResponse> {
    const page = Math.max(1, Number(pageInput) || 1);
    const limit = Math.min(60, Math.max(1, Number(limitInput) || 30));
    const text = [brand, q]
      .filter((part) => part && part.trim())
      .join(' ')
      .trim();
    const settings = await this.settingsService.getCurrentSettings();
    const usdRub = Number(settings.cnyToRub) / Number(settings.cnyToUsd) || 90;

    const parsed = text ? await this.queryService.parse(text, usdRub) : null;
    if (clientId && page === 1 && (text || type)) {
      const itemType =
        (type ? SHOP_TYPE_TO_ITEM[type] : undefined) ??
        (parsed?.engineQuery ? detectItemType(parsed.engineQuery) : null);
      this.scheduleTasteRecord(clientId, text || type || '', parsed?.brand ?? null, itemType);
    }
    const groups = [...(parsed?.groups ?? [])];
    const typeAlts = type ? TYPE_FILTER_ALTS[type] : undefined;
    if (typeAlts) groups.push(typeAlts);
    if (!parsed?.article && groups.length === 0) {
      return { items: [], page, limit, total: 0, hasMore: false, understood: null };
    }

    const { rows, total } = await this.searchRows(
      {
        groups,
        brand: parsed?.brand ?? null,
        article: parsed?.article ?? null,
        maxUsd: parsed?.maxUsd ?? null,
      },
      (parsed?.engineQuery || type || '').toLowerCase(),
      sort,
      (page - 1) * limit,
      limit,
    );

    // Little in our catalog → ask Poizon itself (English query) in the background.
    const engineQuery = [parsed?.engineQuery, typeAlts ? TYPE_ENGINE_WORD[type as string] : null]
      .filter(Boolean)
      .join(' ')
      .trim();
    let searching = false;
    if (page === 1 && total < LIVE_SEARCH_BELOW && engineQuery) {
      searching = clientId
        ? this.scheduleLiveSearch(clientId, engineQuery)
        : this.startLiveSearch(engineQuery);
    }

    return {
      items: rows.map(mapCatalogProduct),
      page,
      limit,
      total,
      hasMore: (page - 1) * limit + rows.length < total,
      searching,
      understood: parsed?.understood || null,
    };
  }

  /** Rows matching every group (one alternative each), ranked by closeness to the query, then sales. */
  async searchRows(
    query: {
      groups: string[][];
      brand: string | null;
      article: string | null;
      maxUsd: number | null;
    },
    rankText: string,
    sort: CatalogSortKey,
    offset: number,
    limit: number,
  ): Promise<{ rows: CatalogProduct[]; total: number }> {
    const conds: Prisma.Sql[] = [Prisma.sql`is_active = true`];
    for (const group of query.groups) {
      const isBrandGroup = query.brand && group[0] === query.brand.toLowerCase();
      const alts = group.map((alt) => alt.toLowerCase().trim()).filter(Boolean);
      const parts = alts.map((alt) =>
        // Short words («on», «tee», «cap») only as whole words, longer ones anywhere (trigram index).
        alt.length <= 4
          ? Prisma.sql`search_text ~ ${`\\m${escapeRegex(alt)}\\M`}`
          : Prisma.sql`search_text LIKE ${`%${escapeLike(alt)}%`}`,
      );
      if (isBrandGroup) parts.unshift(Prisma.sql`brand = ${query.brand}`);
      if (parts.length) conds.push(Prisma.sql`(${Prisma.join(parts, ' OR ')})`);
    }
    if (query.article) {
      const compact = query.article.replace(/[\s-]/g, '');
      conds.push(
        Prisma.sql`(upper(replace(replace(coalesce(article, ''), '-', ''), ' ', '')) = ${compact} OR search_text LIKE ${`%${escapeLike(query.article.toLowerCase())}%`})`,
      );
    }
    if (query.maxUsd) conds.push(Prisma.sql`price_usd <= ${query.maxUsd}`);
    const where = Prisma.join(conds, ' AND ');
    const order =
      sort === 'price_asc'
        ? Prisma.sql`price_usd ASC`
        : sort === 'price_desc'
          ? Prisma.sql`price_usd DESC`
          : rankText
            ? Prisma.sql`similarity(search_text, ${rankText}) DESC, sold_rank DESC`
            : Prisma.sql`sold_rank DESC`;

    const [rows, counted] = await Promise.all([
      this.prisma.$queryRaw<RawCatalogRow[]>(
        Prisma.sql`SELECT spu_id, title, article, image_url, price_cny, price_usd, sold_text, sold_rank
                   FROM catalog_products WHERE ${where} ORDER BY ${order} LIMIT ${limit} OFFSET ${offset}`,
      ),
      this.prisma.$queryRaw<Array<{ n: number }>>(
        Prisma.sql`SELECT count(*)::int AS n FROM catalog_products WHERE ${where}`,
      ),
    ]);
    return { rows: rows.map(fromRaw), total: counted[0]?.n ?? 0 };
  }

  /** The finished query teaches the «Для вас» feed (half-typed ones are replaced before they count). */
  private scheduleTasteRecord(
    clientId: string,
    query: string,
    brand: string | null,
    itemType: string | null,
  ): void {
    const pending = this.tastePending.get(clientId);
    if (pending?.query === query) return;
    if (pending) clearTimeout(pending.timer);
    const timer = setTimeout(() => {
      if (this.tastePending.get(clientId)?.query === query) this.tastePending.delete(clientId);
      this.taste.recordSearch(clientId, 'search', { query, brand, itemType });
    }, LIVE_SETTLE_MS);
    this.tastePending.set(clientId, { query, timer });
  }

  /**
   * Live search after the client stops typing: each new query of the same
   * client replaces the waiting one, so half-typed words never reach Poizon.
   * The shop's follow-up poll for the same query keeps the waiting one.
   */
  private scheduleLiveSearch(clientId: string, engineQuery: string): boolean {
    const key = engineQuery.toLowerCase();
    if (this.liveInFlight.has(key)) return true;
    const last = this.liveDone.get(key);
    if (last && Date.now() - last < LIVE_REPEAT_MS) return false;
    const pending = this.livePending.get(clientId);
    if (pending?.key === key) return true;
    if (pending) clearTimeout(pending.timer);
    const timer = setTimeout(() => {
      if (this.livePending.get(clientId)?.key === key) this.livePending.delete(clientId);
      this.startLiveSearch(key);
    }, LIVE_SETTLE_MS);
    this.livePending.set(clientId, { key, timer });
    return true;
  }

  /**
   * Poizon search for `engineQuery` in the background (the engine takes
   * 5–50 s for a new query). Returns whether it is running now. The same
   * query isn't repeated for 3 days; at most 3 run at once (the engine
   * serves one page at a time anyway).
   */
  startLiveSearch(engineQuery: string): boolean {
    const key = engineQuery.toLowerCase();
    if (this.liveInFlight.has(key)) return true;
    const last = this.liveDone.get(key);
    if (last && Date.now() - last < LIVE_REPEAT_MS) return false;
    if (this.liveInFlight.size >= 3) return false;
    this.liveInFlight.add(key);
    void this.catalogSyncService
      .syncKeywordNow(key)
      .catch((error) =>
        this.logger.warn(
          `Live search «${key}» failed: ${error instanceof Error ? error.message : String(error)}`,
        ),
      )
      .finally(() => {
        this.liveInFlight.delete(key);
        this.liveDone.set(key, Date.now());
      });
    return true;
  }

  /** Waits for a live search (photo search needs the result in the same request). */
  async liveSearchNow(engineQuery: string, timeoutMs: number): Promise<void> {
    const key = engineQuery.toLowerCase();
    const last = this.liveDone.get(key);
    if (last && Date.now() - last < LIVE_REPEAT_MS) return;
    const run = this.catalogSyncService
      .syncKeywordNow(key)
      .finally(() => this.liveDone.set(key, Date.now()));
    await Promise.race([
      run.catch(() => undefined),
      new Promise((resolve) => setTimeout(resolve, timeoutMs)),
    ]);
  }

  /**
   * `bestField` is the "best"-sort column, which differs between the plain
   * feed (`popularityOrder asc` — position in the curated top-60) and
   * keyword search (`soldRank desc` — raw sales count). price_asc/desc are
   * the same `priceUsd` ordering either way.
   */
  private resolveOrderBy(
    sort: CatalogSortKey,
    bestField: 'popularityOrder' | 'soldRank',
  ): Prisma.CatalogProductOrderByWithRelationInput {
    if (sort === 'price_asc') return { priceUsd: 'asc' };
    if (sort === 'price_desc') return { priceUsd: 'desc' };
    return bestField === 'popularityOrder' ? { popularityOrder: 'asc' } : { soldRank: 'desc' };
  }
}
