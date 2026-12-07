import { Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';

import { PrismaService } from '../../../prisma/prisma.service';
import { SettingsService } from '../../settings/settings.service';
import {
  CATALOG_BRANDS,
  CRAWL_TYPES_ALL,
  CRAWL_TYPES_MAIN,
  detectBrand,
} from '../data/catalog-brands';
import { CatalogEngineClientService, type CatalogSortKey } from './catalog-engine-client.service';
import { CatalogSyncService } from './catalog-sync.service';

/** One engine visit fetches these sorts (60 cards each) for a query. */
const CRAWL_SORTS: CatalogSortKey[] = ['best', 'price_asc', 'price_desc'];
/** A full pass over the brand list is repeated after this long (refreshes «от» prices). */
const CYCLE_EVERY_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * New Year things on Poizon (Christmas editions, Chinese New Year / Year of
 * the Horse collections, gift sets) — fetched once per season, one query
 * every 2 minutes, day or night, from 1 December. They feed «Новогодние
 * находки» in the shop.
 */
const NEW_YEAR_QUERIES = [
  'christmas',
  'merry christmas',
  'xmas',
  'chinese new year',
  'lunar new year',
  'year of the horse',
  'horse year',
  'cny',
  'nike cny',
  'jordan cny',
  'adidas chinese new year',
  'new balance lunar new year',
  'new year limited',
  'snowflake',
  'santa',
  'gift box',
  'gift set',
  'perfume gift set',
  'lipstick gift box',
  'holiday collection',
  // winter editions
  'nike acclimate',
  'nike winterized',
  'winterized',
  'gore-tex sneakers',
  'winter sneakers',
  'snow boots',
  'ugg winter',
  'down jacket winter',
  'fleece lined sneakers',
  'timberland winter boots',
];

/**
 * Fills the catalog with the brands people know (data/catalog-brands.ts):
 * brand × type queries to the engine, every sort, niche models included.
 * Runs only at night (01:00–07:59 Moscow), one query per minute, so client
 * price lookups — which share the engine and its one-page-at-a-time browser —
 * are never kept waiting. Cards of unknown brands from these queries are
 * dropped; they still arrive through live search and links. Progress lives
 * in catalog_crawl_state, so restarts continue where it stopped.
 */
@Injectable()
export class CatalogCrawlService implements OnModuleInit {
  private readonly logger = new Logger(CatalogCrawlService.name);
  private running = false;
  private readonly queries = buildCrawlQueries();

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(CatalogEngineClientService) private readonly engine: CatalogEngineClientService,
    @Inject(CatalogSyncService) private readonly sync: CatalogSyncService,
    @Inject(SettingsService) private readonly settings: SettingsService,
  ) {}

  private seasonRunning = false;

  /** Once per season: New Year things for «Новогодние находки». */
  @Cron('*/2 * * * *')
  async seasonTick(): Promise<void> {
    const msk = new Date(Date.now() + 3 * 60 * 60 * 1000);
    const month = msk.getUTCMonth();
    if (month !== 11 && month !== 0) return;
    if (this.seasonRunning || this.running || this.sync.syncing) return;
    if ((process.env.CATALOG_CRAWL ?? '').toLowerCase() === 'off') return;
    const year = month === 11 ? msk.getUTCFullYear() : msk.getUTCFullYear() - 1;
    const key = `season_crawl:newyear:${year}`;
    this.seasonRunning = true;
    try {
      const flag = await this.prisma.appFlag.findUnique({ where: { key } });
      const position = Number(flag?.value ?? 0);
      if (position >= NEW_YEAR_QUERIES.length) return;
      const query = NEW_YEAR_QUERIES[position];
      const settings = await this.settings.getCurrentSettings();
      const slices = await this.engine.searchMulti(query, CRAWL_SORTS);
      let saved = 0;
      const seen = new Set<string>();
      for (const sort of CRAWL_SORTS) {
        for (const item of slices[sort] ?? []) {
          if (seen.has(item.spuId)) continue;
          seen.add(item.spuId);
          // Known brands only — no noname decorations.
          if (!detectBrand(item.title)) continue;
          if (await this.sync.saveItem(item, settings)) saved++;
        }
      }
      await this.prisma.appFlag.upsert({
        where: { key },
        create: { key, value: String(position + 1) },
        update: { value: String(position + 1) },
      });
      this.logger.log(
        `New Year crawl ${position + 1}/${NEW_YEAR_QUERIES.length} «${query}»: saved ${saved}`,
      );
    } catch (error) {
      this.logger.warn(
        `New Year crawl failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    } finally {
      this.seasonRunning = false;
    }
  }

  onModuleInit(): void {
    this.logger.log(`Catalog crawl: ${this.queries.length} queries per pass`);
    void this.backfillBrands();
  }

  @Cron('* 1-7 * * *', { timeZone: 'Europe/Moscow' })
  async tick(): Promise<void> {
    if (
      this.running ||
      this.seasonRunning ||
      this.sync.syncing ||
      (process.env.CATALOG_CRAWL ?? '').toLowerCase() === 'off'
    )
      return;
    this.running = true;
    try {
      await this.step();
    } catch (error) {
      this.logger.warn(
        `Crawl step failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    } finally {
      this.running = false;
    }
  }

  private async step(): Promise<void> {
    const state = await this.prisma.catalogCrawlState.upsert({
      where: { id: 1 },
      create: { id: 1 },
      update: {},
    });
    let position = state.position;
    if (position >= this.queries.length) {
      // Pass done — wait until the next one is due.
      if (state.cycleFinishedAt && Date.now() - state.cycleFinishedAt.getTime() < CYCLE_EVERY_MS)
        return;
      position = 0;
    }
    if (position === 0) {
      await this.prisma.catalogCrawlState.update({
        where: { id: 1 },
        data: { cycleStartedAt: new Date() },
      });
    }

    const { query, brand } = this.queries[position];
    const settings = await this.settings.getCurrentSettings();
    const started = Date.now();
    const slices = await this.engine.searchMulti(query, CRAWL_SORTS);
    let saved = 0;
    let skipped = 0;
    const seen = new Set<string>();
    for (const sort of CRAWL_SORTS) {
      for (const item of slices[sort] ?? []) {
        if (seen.has(item.spuId)) continue;
        seen.add(item.spuId);
        // Only cards of the brand we asked for (Poizon mixes in look-alikes from unknown brands).
        if (detectBrand(item.title) !== brand) {
          skipped++;
          continue;
        }
        if (await this.sync.saveItem(item, settings)) saved++;
      }
    }

    const next = position + 1;
    await this.prisma.catalogCrawlState.update({
      where: { id: 1 },
      data: {
        position: next,
        updatedAt: new Date(),
        ...(next >= this.queries.length ? { cycleFinishedAt: new Date() } : {}),
      },
    });
    this.logger.log(
      `Crawl ${next}/${this.queries.length} «${query}»: saved ${saved}, other brands ${skipped}, ${Math.round((Date.now() - started) / 1000)} s`,
    );
  }

  /** Cards saved before brands existed get theirs once (cheap: titles only). */
  private async backfillBrands(): Promise<void> {
    try {
      const rows = await this.prisma.catalogProduct.findMany({
        where: { brand: null },
        select: { spuId: true, title: true },
      });
      let set = 0;
      for (const row of rows) {
        const brand = detectBrand(row.title);
        if (!brand) continue;
        await this.prisma.catalogProduct.update({ where: { spuId: row.spuId }, data: { brand } });
        set++;
      }
      if (set) this.logger.log(`Brand backfill: ${set} of ${rows.length} cards`);
    } catch (error) {
      this.logger.warn(
        `Brand backfill failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
}

/** Tier 1: brand + brand × every type; tier 2: brand + main types; tier 3: brand alone. */
export function buildCrawlQueries(): Array<{ query: string; brand: string }> {
  const out: Array<{ query: string; brand: string }> = [];
  for (const b of CATALOG_BRANDS) {
    out.push({ query: b.name, brand: b.name });
    const types =
      b.tier === 1 ? CRAWL_TYPES_ALL : b.tier === 2 ? (b.types ?? CRAWL_TYPES_MAIN) : [];
    for (const type of types) out.push({ query: `${b.name} ${type}`, brand: b.name });
  }
  return out;
}
