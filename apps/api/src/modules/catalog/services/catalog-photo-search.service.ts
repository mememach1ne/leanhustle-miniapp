import { createHash } from 'node:crypto';

import Anthropic from '@anthropic-ai/sdk';
import type { CatalogPhotoSearchResponse, CatalogProductDto } from '@lean-poizon/shared';
import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
} from '@nestjs/common';

import { CatalogService } from '../catalog.service';
import { CATALOG_BRANDS } from '../data/catalog-brands';
import { detectItemType } from '../data/catalog-item-type';
import { UserTasteService } from './user-taste.service';

const MODEL = 'claude-haiku-5-5';
/** Photo searches per user per day (each costs ≈ $0.002–0.004). */
const DAILY_LIMIT = 30;
const CANDIDATES = 12;
const MAX_IMAGE_BYTES = 3 * 1024 * 1024;
/** Poizon's CDN resizes on request: ~7 KB instead of ~175 KB per candidate. */
const POIZON_THUMB = 'x-oss-process=image/resize,w_256/format,webp';
/** Waiting for Poizon itself when our catalog has little (nginx cuts at 60 s). */
const LIVE_WAIT_MS = 32_000;

type ImageBlock = Anthropic.Beta.BetaImageBlockParam;
type TextBlock = Anthropic.Beta.BetaTextBlockParam;

interface Identified {
  is_product: boolean;
  brand: string | null;
  model: string | null;
  colorway: string | null;
  /** English words the title must contain, most specific first. */
  keywords: string[];
  /** How titles name this kind of item: ["sneaker","shoes"], ["down jacket","puffer"]… — always required. */
  type_words: string[];
  /** English query for Poizon search, ≤ 6 words. */
  query: string | null;
  /** Short Russian description: «Nike Dunk Low Panda». */
  label: string | null;
}

/**
 * «Найти по фото» in the shop: Claude Haiku says what the photo shows
 * (brand, model, colourway), the catalog is searched with that (Poizon
 * itself too when we have little), then Haiku compares the photo with the
 * small photos of the best candidates and puts the same item first.
 */
@Injectable()
export class CatalogPhotoSearchService {
  private readonly logger = new Logger(CatalogPhotoSearchService.name);
  private client: Anthropic | null = null;
  private readonly usage = new Map<string, { day: string; count: number }>();
  private readonly cache = new Map<
    string,
    { at: number; result: Omit<CatalogPhotoSearchResponse, 'left'> }
  >();

  constructor(
    @Inject(CatalogService) private readonly catalog: CatalogService,
    @Inject(UserTasteService) private readonly taste: UserTasteService,
  ) {}

  async search(userId: string, base64: string): Promise<CatalogPhotoSearchResponse> {
    const client = this.anthropic();
    if (!client)
      throw new HttpException('Поиск по фото временно недоступен.', HttpStatus.SERVICE_UNAVAILABLE);
    const image = this.toImage(base64);
    const hash = createHash('sha256').update(image.data).digest('hex');

    const cached = this.cache.get(hash);
    if (cached && Date.now() - cached.at < 24 * 60 * 60 * 1000)
      return { ...cached.result, left: this.left(userId) };
    const left = this.take(userId);

    const spend: Array<[number, number]> = [];
    const photo: ImageBlock = {
      type: 'image',
      source: { type: 'base64', media_type: image.mediaType, data: image.data },
    };
    const what = await this.identify(client, photo, spend);
    if (!what || !what.is_product || (!what.query && what.keywords.length === 0)) {
      return { understood: null, items: [], left };
    }

    const brand = what.brand
      ? (CATALOG_BRANDS.find((b) => b.name.toLowerCase() === what.brand!.toLowerCase())?.name ??
        what.brand)
      : null;
    this.taste.recordSearch(userId, 'photo', {
      query: what.query ?? what.keywords.join(' '),
      brand,
      itemType: detectItemType([...what.type_words, what.query ?? ''].join(' ')),
    });
    const brandEntry = CATALOG_BRANDS.find((b) => b.name === brand);
    const brandGroup = brand
      ? [[brand, ...(brandEntry?.aliases ?? [])].map((a) => a.toLowerCase())]
      : [];
    const words = what.keywords
      .map((k) => k.toLowerCase().trim())
      .filter((k) => k && k !== brand?.toLowerCase());
    const rankText = (what.query ?? [brand, ...words].join(' ')).toLowerCase();

    // Most specific first; loosen (fewer words) until something is found.
    const local = async () => {
      for (let n = words.length; n >= 0; n--) {
        // Model words already pin the kind of item (many titles don't say «shoes»);
        // with the brand alone, the kind of item must match.
        const typeGroup =
          n === 0 && what.type_words.length ? [what.type_words.map((w) => w.toLowerCase())] : [];
        const groups = [...brandGroup, ...typeGroup, ...words.slice(0, n).map((w) => [w])];
        if (groups.length === 0) break;
        const { rows } = await this.catalog.searchRows(
          { groups, brand, article: null, maxUsd: null },
          rankText,
          'best',
          0,
          CANDIDATES,
        );
        if (rows.length >= 4 || (n === 0 && rows.length > 0)) return rows;
      }
      return [];
    };
    const toDto = (row: Awaited<ReturnType<typeof local>>[number]): CatalogProductDto => ({
      spuId: row.spuId,
      title: row.title,
      article: row.article,
      imageUrl: row.imageUrl,
      priceUsd: Number(row.priceUsd),
      priceCny: Number(row.priceCny),
      soldText: row.soldText,
      soldRank: row.soldRank,
    });

    let rows = await local();
    let searchedPoizon = false;
    if (rows.length < 4 && what.query) {
      await this.catalog.liveSearchNow(what.query, LIVE_WAIT_MS);
      searchedPoizon = true;
      rows = await local();
    }
    let ranked =
      rows.length > 1 ? await this.rank(client, photo, rows.map(toDto), spend) : rows.map(toDto);
    // Nothing is the same item — maybe Poizon has it and we don't yet.
    if (!searchedPoizon && what.query && !ranked.some((r) => r.match === 'same')) {
      await this.catalog.liveSearchNow(what.query, LIVE_WAIT_MS);
      const again = await local();
      if (again.some((r) => !rows.some((old) => old.spuId === r.spuId))) {
        ranked = await this.rank(client, photo, again.map(toDto), spend);
      }
    }
    // When something matches, the clearly different cards only get in the way.
    if (ranked.some((r) => r.match)) ranked = ranked.filter((r) => r.match);

    const cost = spend.reduce((sum, [i, o]) => sum + (i * 0.1 + o * 0.5) / 1_000_000, 0);
    this.logger.log(
      `Photo search «${what.label ?? what.query}»: ${ranked.length} cards, ${ranked.filter((r) => r.match === 'same').length} same · $${cost.toFixed(4)}`,
    );
    const result = { understood: what.label ?? what.query, items: ranked };
    this.cache.set(hash, { at: Date.now(), result });
    return { ...result, left };
  }

  private async identify(
    client: Anthropic,
    photo: ImageBlock,
    spend: Array<[number, number]>,
  ): Promise<Identified | null> {
    return this.ask<Identified>(
      client,
      spend,
      [
        photo,
        {
          type: 'text',
          text: [
            'A shopper sent this photo (or screenshot) to find the same item in a shop of Poizon (Dewu) products:',
            'sneakers, clothing, bags, accessories, watches, perfume, electronics, toys.',
            'Identify the main item: brand, model, colorway. keywords: 1-4 English words that the product title',
            'would contain, most specific first (e.g. ["dunk","low","panda"] or ["nuptse","1996"]); do not repeat the brand.',
            'type_words: 1-4 lowercase English words a title uses for this kind of item, e.g. ["sneaker","shoes","trainer"],',
            '["down jacket","puffer","padded"], ["hoodie","sweatshirt"], ["bag","tote"], ["watch"].',
            'query: an English Poizon search query, at most 6 words ("Nike Dunk Low Panda").',
            'label: the item in short Russian or brand + model as people say it ("Nike Dunk Low Panda", "пуховик The North Face Nuptse").',
            'If the photo shows no product to buy, is_product false.',
          ].join('\n'),
        },
      ],
      {
        type: 'object',
        properties: {
          is_product: { type: 'boolean' },
          brand: { type: ['string', 'null'] },
          model: { type: ['string', 'null'] },
          colorway: { type: ['string', 'null'] },
          keywords: { type: 'array', items: { type: 'string' } },
          type_words: { type: 'array', items: { type: 'string' } },
          query: { type: ['string', 'null'] },
          label: { type: ['string', 'null'] },
        },
        required: [
          'is_product',
          'brand',
          'model',
          'colorway',
          'keywords',
          'type_words',
          'query',
          'label',
        ],
        additionalProperties: false,
      },
    );
  }

  /** Same item first (marked), then similar, then the rest in catalog order. */
  private async rank(
    client: Anthropic,
    photo: ImageBlock,
    items: CatalogProductDto[],
    spend: Array<[number, number]>,
  ): Promise<CatalogProductDto[]> {
    const thumbs = await Promise.all(items.map((i) => this.fetchImage(this.thumb(i.imageUrl))));
    const content: Array<ImageBlock | TextBlock> = [
      { type: 'text', text: 'The shopper photo:' },
      photo,
    ];
    items.forEach((item, index) => {
      content.push({ type: 'text', text: `Candidate ${index}: ${item.title}` });
      const img = thumbs[index];
      if (img) content.push(img);
    });
    content.push({
      type: 'text',
      text: [
        'For each candidate say how it compares to the item on the shopper photo:',
        '"same" — same model and colorway; "similar" — same model in another colorway or a very close model;',
        '"different" — anything else. Return every candidate index once.',
      ].join('\n'),
    });
    const verdict = await this.ask<{
      results: Array<{ index: number; match: 'same' | 'similar' | 'different' }>;
    }>(client, spend, content, {
      type: 'object',
      properties: {
        results: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              index: { type: 'integer' },
              match: { type: 'string', enum: ['same', 'similar', 'different'] },
            },
            required: ['index', 'match'],
            additionalProperties: false,
          },
        },
      },
      required: ['results'],
      additionalProperties: false,
    }).catch(() => null);
    if (!verdict) return items;
    const matchOf = new Map(verdict.results.map((r) => [r.index, r.match]));
    const order = { same: 0, similar: 1, different: 2 } as const;
    return items
      .map((item, index) => ({ item, index, match: matchOf.get(index) ?? 'different' }))
      .sort((a, b) => order[a.match] - order[b.match] || a.index - b.index)
      .map(({ item, match }) => (match === 'different' ? item : { ...item, match }));
  }

  private async ask<T>(
    client: Anthropic,
    spend: Array<[number, number]>,
    content: Array<ImageBlock | TextBlock>,
    schema: Record<string, unknown>,
  ): Promise<T | null> {
    const response = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 1500,
      output_config: { effort: 'low', format: { type: 'json_schema', schema } },
      messages: [{ role: 'user', content }],
    });
    spend.push([response.usage.input_tokens, response.usage.output_tokens]);
    if (response.stop_reason === 'refusal') return null;
    const text = response.content.find(
      (b): b is Anthropic.Beta.BetaTextBlock => b.type === 'text',
    )?.text;
    if (!text) return null;
    try {
      return JSON.parse(text) as T;
    } catch {
      return null;
    }
  }

  private toImage(base64: string): {
    data: string;
    mediaType: 'image/jpeg' | 'image/png' | 'image/webp';
  } {
    const match = base64.match(/^data:(image\/(?:jpeg|png|webp));base64,(.+)$/);
    const mediaType = (match?.[1] ?? 'image/jpeg') as 'image/jpeg' | 'image/png' | 'image/webp';
    const data = match?.[2] ?? base64;
    const bytes = Buffer.from(data, 'base64');
    if (bytes.length < 1000 || bytes.length > MAX_IMAGE_BYTES) {
      throw new BadRequestException('Не получилось прочитать фото — попробуйте другое.');
    }
    return { data, mediaType };
  }

  private thumb(url: string): string {
    try {
      const parsed = new URL(url);
      if (!/(^|\.)(poizon\.com|dewu\.com|dewucdn\.com)$/i.test(parsed.hostname) || parsed.search)
        return url;
      return `${url}?${POIZON_THUMB}`;
    } catch {
      return url;
    }
  }

  private async fetchImage(url: string): Promise<ImageBlock | null> {
    try {
      const res = await fetch(url, {
        signal: AbortSignal.timeout(8_000),
        headers: { 'User-Agent': 'Mozilla/5.0' },
      });
      if (!res.ok) return null;
      const type = (res.headers.get('content-type') ?? '').split(';')[0].trim();
      const mediaType =
        type === 'image/png' || type === 'image/webp' || type === 'image/gif'
          ? type
          : /\.webp|format,webp/i.test(url)
            ? 'image/webp'
            : 'image/jpeg';
      const bytes = Buffer.from(await res.arrayBuffer());
      if (bytes.length === 0 || bytes.length > MAX_IMAGE_BYTES) return null;
      return {
        type: 'image',
        source: { type: 'base64', media_type: mediaType, data: bytes.toString('base64') },
      };
    } catch {
      return null;
    }
  }

  private today(): string {
    return new Date().toISOString().slice(0, 10);
  }

  private left(userId: string): number {
    const u = this.usage.get(userId);
    return u && u.day === this.today() ? Math.max(0, DAILY_LIMIT - u.count) : DAILY_LIMIT;
  }

  /** Counts one search; refuses once today's limit is used up. */
  private take(userId: string): number {
    const day = this.today();
    const u = this.usage.get(userId);
    const count = u && u.day === day ? u.count : 0;
    if (count >= DAILY_LIMIT) {
      throw new HttpException(
        'На сегодня поиск по фото закончился — попробуйте завтра или найдите товар по названию.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    this.usage.set(userId, { day, count: count + 1 });
    return DAILY_LIMIT - count - 1;
  }

  private anthropic(): Anthropic | null {
    if (this.client) return this.client;
    if (!process.env.ANTHROPIC_API_KEY) return null;
    this.client = new Anthropic();
    return this.client;
  }
}
