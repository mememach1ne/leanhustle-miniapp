import Anthropic from '@anthropic-ai/sdk';
import { poizonProductUrl } from '@lean-poizon/shared';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { PrismaService } from '../../prisma/prisma.service';
import { type CatalogEngineItem, CatalogEngineClientService } from '../catalog/services/catalog-engine-client.service';
import { ChatCalcService } from '../chat-calc/chat-calc.service';
import { SettingsService } from '../settings/settings.service';
import { type WbProduct, wbArticleFromLink, WildberriesClientService } from './wildberries-client.service';

/** Cheap model: builds the Poizon query and compares the photos. */
const MODEL_FAST = 'claude-haiku-5-5';
/** Re-checks a candidate only when the fast model isn't sure. */
const MODEL_CHECK = 'claude-sonnet-5-5';
/** $ per 1M tokens (input, output) — for the cost line in the reply and the log. */
const PRICE_PER_M: Record<string, [number, number]> = {
  [MODEL_FAST]: [0.1, 0.5],
  [MODEL_CHECK]: [2, 10],
};
const MODEL_LABEL: Record<string, string> = { [MODEL_FAST]: 'Haiku', [MODEL_CHECK]: 'Sonnet' };
/** The same WB product isn't checked again for a day. */
const CACHE_MS = 24 * 60 * 60 * 1000;
/** Poizon's CDN (Aliyun OSS) resizes on the fly: 175 KB → ~7 KB, ~150 image tokens instead of ~1300. */
const POIZON_THUMB = 'x-oss-process=image/resize,w_384/format,webp';
const MAX_CANDIDATES = 8;
const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const LINK_RE = /https?:\/\/[^\s<>"']+/gi;
const OTHER_RU_MARKETS = /(ozon\.ru|market\.yandex\.|ya\.cc|megamarket\.ru|lamoda\.ru|aliexpress\.ru)/i;
/** «найди Nike Dunk Low Panda» — search by a typed name. */
const SEARCH_RE = /^\s*(?:найди|найти|поиск)[\s:,.-]+([\s\S]+)$/i;

type ImageBlock = Anthropic.Beta.BetaImageBlockParam;
type TextBlock = Anthropic.Beta.BetaTextBlockParam;

/** What we look for: a WB card, a name from an Ozon / Market link, a photo or a typed name. */
interface Source {
  key: string;
  /** «Wildberries», «Ozon», «Яндекс Маркет», «Фото», «Название». */
  market: string;
  name: string;
  brand: string | null;
  subject: string | null;
  vendorCode: string | null;
  articleHints: string[];
  options: string[];
  description: string | null;
  /** Photo URLs to try in order (small first). */
  photoUrls: string[];
  /** A photo already downloaded (sent to the bot). */
  photo?: ImageBlock | null;
  priceRub: number | null;
}

const fromWb = (p: WbProduct): Source => ({
  key: `wb:${p.nm}`,
  market: 'Wildberries',
  name: p.name,
  brand: p.brand,
  subject: p.subject,
  vendorCode: p.vendorCode,
  articleHints: p.articleHints,
  options: p.options,
  description: p.description,
  photoUrls: [p.photoThumbUrl, p.photoUrl],
  priceRub: p.priceRub,
});

const bare = (key: string, market: string, name: string, photo: ImageBlock | null = null): Source => ({
  key,
  market,
  name,
  brand: null,
  subject: null,
  vendorCode: null,
  articleHints: [],
  options: [],
  description: null,
  photoUrls: [],
  photo,
  priceRub: null,
});

interface Match {
  item: CatalogEngineItem;
  how: 'article' | 'photo';
  note?: string;
}

/** Tokens spent on one check, per Claude call. */
interface Spend {
  calls: Array<{ model: string; input: number; output: number }>;
}

const spendUsd = (spend: Spend) =>
  spend.calls.reduce((sum, c) => {
    const [pin, pout] = PRICE_PER_M[c.model] ?? [0, 0];
    return sum + (c.input * pin + c.output * pout) / 1_000_000;
  }, 0);

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const rub = (n: number) => `${new Intl.NumberFormat('ru-RU').format(Math.round(n))} ₽`;
/** Articles compare without spaces / dashes / case: «DD1391 100» = «dd1391-100». */
const normArticle = (s: string) => s.toUpperCase().replace(/[\s\-_./]/g, '');

/** The title hidden in an Ozon / Market URL: /product/krossovki-nike-dunk-1612218406/, /product--krossovki-nike/123. */
function slugName(url: string): string | null {
  const slug =
    url.match(/ozon\.ru\/product\/([a-z0-9-]+?)-\d{5,}/i)?.[1] ??
    url.match(/market\.yandex\.[a-z]+\/product--([a-z0-9-]+)/i)?.[1] ??
    url.match(/market\.yandex\.[a-z]+\/card\/([a-z0-9-]+)/i)?.[1];
  return slug ? slug.replace(/-/g, ' ').trim() : null;
}

/**
 * Test feature (owner only): a Wildberries link in the chat with the bot →
 * the same product on Poizon, or «нету». Exact match by the brand article
 * first (Poizon search returns the article of each result); otherwise Claude
 * builds a Poizon search query from the WB card and compares the photos.
 * A found product goes into the usual «Расчёт» card (sizes, delivery, order).
 */
@Injectable()
export class PriceMatchService {
  private readonly logger = new Logger(PriceMatchService.name);
  private readonly running = new Set<string>();
  private readonly cache = new Map<string, { match: Match | null; at: number }>();
  private client: Anthropic | null = null;

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(ConfigService) private readonly config: ConfigService,
    @Inject(WildberriesClientService) private readonly wb: WildberriesClientService,
    @Inject(CatalogEngineClientService) private readonly engine: CatalogEngineClientService,
    @Inject(SettingsService) private readonly settings: SettingsService,
    @Inject(ChatCalcService) private readonly calc: ChatCalcService,
  ) {}

  /**
   * A message from the bot (owner only): a WB / Ozon / Яндекс Маркет link,
   * a photo (with an optional caption) or «найди <название>».
   */
  async intake(input: {
    telegramId: string;
    chatId: string;
    text: string;
    photoFileId?: string;
    username?: string;
    firstName?: string;
    lastName?: string;
  }): Promise<{ handled: boolean }> {
    const links = input.text.match(LINK_RE) ?? [];
    const wbLink = links.find((l) => wbArticleFromLink(l));
    const otherLink = links.find((l) => OTHER_RU_MARKETS.test(l));
    const search = input.text.match(SEARCH_RE)?.[1]?.trim();
    if (!wbLink && !otherLink && !input.photoFileId && !search) return { handled: false };

    const owner = await this.prisma.staffAccount.findFirst({
      where: { telegramId: input.telegramId, isOwner: true, isActive: true },
      select: { id: true },
    });
    if (!owner) return { handled: false };

    if (this.running.has(input.chatId)) {
      await this.send(input.chatId, 'Ещё ищу предыдущий товар — пришлите через минуту.');
      return { handled: true };
    }
    this.running.add(input.chatId);
    await this.send(input.chatId, 'Ищу этот товар на Poizon… Обычно до минуты.');
    void this.run(input, { wbLink, otherLink, search }).finally(() => this.running.delete(input.chatId));
    return { handled: true };
  }

  /** What to look for, from the message. Null = nothing usable (the reason is already sent). */
  private async sourceOf(
    input: { chatId: string; text: string; photoFileId?: string },
    what: { wbLink?: string; otherLink?: string; search?: string },
  ): Promise<Source | null> {
    if (what.wbLink) {
      const product = await this.wb.getProduct(what.wbLink);
      if (!product) await this.send(input.chatId, 'Не получилось открыть этот товар на Wildberries. Проверьте ссылку.');
      return product ? fromWb(product) : null;
    }
    const photo = input.photoFileId ? await this.telegramPhoto(input.photoFileId) : null;
    if (input.photoFileId && !photo) {
      await this.send(input.chatId, 'Не получилось скачать фото — пришлите ещё раз.');
      return null;
    }
    if (what.otherLink) {
      // Ozon / Market don't let the server open their pages (anti-bot), so the name comes from
      // the link itself (the URL slug is the title in translit) and the «Поделиться» text.
      const market = /ozon\./i.test(what.otherLink)
        ? 'Ozon'
        : /market\.yandex|ya\.cc/i.test(what.otherLink)
          ? 'Яндекс Маркет'
          : new URL(what.otherLink).hostname;
      const full = await this.expand(what.otherLink);
      const slug = slugName(full);
      const shared = input.text.replace(LINK_RE, ' ').replace(/\s+/g, ' ').trim();
      const name = [shared, slug].filter(Boolean).join(' / ');
      if (!name && !photo) {
        await this.send(
          input.chatId,
          `Из этой ссылки ${market} не видно названия. Пришлите ссылку вместе с текстом из «Поделиться» или скриншот товара.`,
        );
        return null;
      }
      return bare(`${market}:${full}|${shared}|${input.photoFileId ?? ''}`, market, name || 'см. фото', photo);
    }
    if (photo) {
      const caption = input.text.trim();
      return bare(`photo:${input.photoFileId}`, 'Фото', caption || 'неизвестно — определи по фото', photo);
    }
    return what.search ? bare(`text:${what.search.toLowerCase()}`, 'Название', what.search) : null;
  }

  private async run(
    input: {
      telegramId: string;
      chatId: string;
      text: string;
      photoFileId?: string;
      username?: string;
      firstName?: string;
      lastName?: string;
    },
    what: { wbLink?: string; otherLink?: string; search?: string },
  ): Promise<void> {
    const link = what.wbLink ?? what.otherLink ?? (input.photoFileId ? 'photo' : `«${what.search}»`);
    try {
      const product = await this.sourceOf(input, what);
      if (!product) return;
      const spend: Spend = { calls: [] };
      const cached = this.cache.get(product.key);
      const fromCache = Boolean(cached && Date.now() - cached.at < CACHE_MS);
      const match = fromCache ? cached!.match : await this.findOnPoizon(product, spend);
      const costLine = fromCache ? '<i>Проверка: из кэша (за сутки)</i>' : this.costLine(spend);
      this.logger.log(
        `Price match ${product.key.slice(0, 80)}: ${match ? `${match.how} → spu ${match.item.spuId}` : 'none'}` +
          (fromCache ? ' (cache)' : ` · ${spend.calls.map((c) => `${c.model} ${c.input}/${c.output}`).join(', ') || 'no AI'} · $${spendUsd(spend).toFixed(5)}`),
      );
      if (!match && !this.anthropic()) {
        // Without the key only the article search ran — «нет» would be misleading.
        await this.send(
          input.chatId,
          'По артикулу на Poizon не нашёл, а сверка нейросетью выключена: на сервере нет ключа ANTHROPIC_API_KEY.',
        );
        return;
      }
      if (!fromCache && (match || spend.calls.length > 0)) this.cache.set(product.key, { match, at: Date.now() });
      if (!match) {
        await this.send(
          input.chatId,
          `На Poizon такого товара нет.\n\n<i>${esc(product.market)}: ${esc(product.name)}</i>${costLine ? `\n${costLine}` : ''}`,
        );
        return;
      }
      await this.send(input.chatId, `${await this.describe(product, match)}${costLine ? `\n${costLine}` : ''}`);
      // The usual «Расчёт» card: sizes with prices, delivery to the city, «Оформить».
      await this.calc.intake({
        telegramId: input.telegramId,
        chatId: input.chatId,
        text: poizonProductUrl(String(match.item.spuId)),
        username: input.username,
        firstName: input.firstName,
        lastName: input.lastName,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(`Price match failed for ${link}: ${message}`);
      await this.send(input.chatId, `Поиск не удался: ${esc(message.slice(0, 300))}`);
    }
  }

  /** «Проверка: Haiku → Sonnet · 3 512 / 420 токенов · ≈ $0.0012» (null when no AI ran). */
  private costLine(spend: Spend): string | null {
    if (spend.calls.length === 0) return null;
    const models = [...new Set(spend.calls.map((c) => MODEL_LABEL[c.model] ?? c.model))].join(' → ');
    const input = spend.calls.reduce((n, c) => n + c.input, 0);
    const output = spend.calls.reduce((n, c) => n + c.output, 0);
    const fmt = (n: number) => new Intl.NumberFormat('ru-RU').format(n);
    return `<i>Проверка: ${models} · ${fmt(input)} / ${fmt(output)} токенов · ≈ $${spendUsd(spend).toFixed(4)}</i>`;
  }

  private async findOnPoizon(product: Source, spend: Spend): Promise<Match | null> {
    const seen = new Map<string, CatalogEngineItem>();
    const remember = (items: CatalogEngineItem[]) => items.forEach((i) => seen.set(i.spuId, i));

    // 1. Exact: the brand article (WB vendor code / «Артикул производителя» / a code in the name).
    for (const article of this.articleCandidates(product).slice(0, 2)) {
      const items = await this.engine.search(article).catch(() => [] as CatalogEngineItem[]);
      remember(items.slice(0, MAX_CANDIDATES));
      const exact = items.find((i) => i.article && normArticle(i.article) === normArticle(article));
      if (exact) return { item: exact, how: 'article' };
    }

    // 2. Claude: a Poizon query from the card, then a photo check of the results.
    const client = this.anthropic();
    if (!client) {
      this.logger.warn('ANTHROPIC_API_KEY is not set — price match by photo is off');
      return null;
    }
    let wbPhoto: ImageBlock | null = product.photo ?? null;
    for (const url of product.photoUrls) wbPhoto ??= await this.image(url);
    const query = await this.buildQuery(client, product, wbPhoto, spend);
    if (!query) return null;
    remember((await this.engine.search(query).catch(() => [] as CatalogEngineItem[])).slice(0, MAX_CANDIDATES));

    const candidates = [...seen.values()].slice(0, MAX_CANDIDATES);
    if (candidates.length === 0) return null;
    return this.pickSame(client, product, wbPhoto, candidates, spend);
  }

  private articleCandidates(product: Source): string[] {
    const fromName = product.name.match(/\b[A-Z]{1,4}\d{3,6}[- ]?\d{0,4}\b/g) ?? [];
    const all = [...product.articleHints, ...fromName, product.vendorCode ?? ''];
    const unique: string[] = [];
    for (const raw of all) {
      const value = raw.trim();
      // A brand article has digits and isn't a bare WB-style number.
      if (value.length < 5 || value.length > 24 || !/\d/.test(value) || !/[A-Za-z]/.test(value)) continue;
      if (!unique.some((u) => normArticle(u) === normArticle(value))) unique.push(value);
    }
    return unique;
  }

  private async buildQuery(
    client: Anthropic,
    product: Source,
    photo: ImageBlock | null,
    spend: Spend,
  ): Promise<string | null> {
    const result = await this.ask<{ query: string | null }>(
      client,
      MODEL_FAST,
      spend,
      [
        ...(photo ? [photo] : []),
        {
          type: 'text',
          text: [
            `A product from ${product.market} (a Russian marketplace, a photo the user sent, or a typed name) is below,`,
            'and its photo above, if present. With only a photo, identify the brand and model from it (logo, design).',
            'Write the search query that finds exactly this product on Poizon (Dewu), a Chinese marketplace for branded',
            'sneakers, clothing, bags, accessories and electronics. Poizon search works best with the brand and model name',
            'in English (e.g. "Nike Dunk Low Panda", "New Balance 530", "The North Face Nuptse 1996"), at most 6 words.',
            'If the product is unbranded or a generic item Poizon would not sell, return query null.',
            '',
            this.cardText(product),
          ].join('\n'),
        },
      ],
      {
        type: 'object',
        properties: { query: { type: ['string', 'null'] } },
        required: ['query'],
        additionalProperties: false,
      },
    );
    const query = result?.query?.trim();
    return query ? query.slice(0, 80) : null;
  }

  private async pickSame(
    client: Anthropic,
    product: Source,
    wbPhoto: ImageBlock | null,
    candidates: CatalogEngineItem[],
    spend: Spend,
  ): Promise<Match | null> {
    const content: Array<ImageBlock | TextBlock> = [
      {
        type: 'text',
        text:
          `Product A — from ${product.market}:\n${this.cardText(product)}` +
          (wbPhoto
            ? ''
            : '\nThere is no photo of product A: judge by its name; confidence "high" only if the name states brand, model and colorway.'),
      },
      ...(wbPhoto ? [wbPhoto] : []),
    ];
    const images = await Promise.all(candidates.map((c) => this.image(this.thumb(c.image))));
    candidates.forEach((c, i) => {
      content.push({ type: 'text', text: `Candidate ${i} — Poizon: ${c.title}${c.article ? ` (article ${c.article})` : ''}` });
      const img = images[i];
      if (img) content.push(img);
    });
    content.push({
      type: 'text',
      text: [
        'Which candidate is the SAME product as product A: same brand, same model and same colorway?',
        'Size does not matter. A different colorway, a different model of the same line, or a similar-looking item from',
        'another brand is NOT the same. If none is clearly the same, answer index null.',
        'confidence "high" only when brand, model and colorway all clearly match.',
        'reason: one short sentence in Russian for the shop owner about what matches or differs (brand, model,',
        'colorway). Do not mention «product A», «candidate» or numbers — name the things themselves.',
      ].join('\n'),
    });

    const schema = {
      type: 'object',
      properties: {
        index: { type: ['integer', 'null'] },
        confidence: { type: 'string', enum: ['high', 'medium', 'low'] },
        reason: { type: 'string' },
      },
      required: ['index', 'confidence', 'reason'],
      additionalProperties: false,
    };
    type Verdict = { index: number | null; confidence: 'high' | 'medium' | 'low'; reason: string };
    const accept = (v: Verdict | null): Match | null => {
      if (!v || v.index === null || v.confidence !== 'high') return null;
      const item = candidates[v.index];
      return item ? { item, how: 'photo', note: v.reason } : null;
    };

    // Haiku decides when it is sure either way; only a «medium» answer goes to Sonnet.
    const fast = await this.ask<Verdict>(client, MODEL_FAST, spend, content, schema);
    if (fast?.confidence !== 'medium') return accept(fast);
    return accept(await this.ask<Verdict>(client, MODEL_CHECK, spend, content, schema));
  }

  /** Small copy of a Poizon photo (their CDN resizes on request). */
  private thumb(url: string | null | undefined): string | null {
    if (!url) return null;
    try {
      const parsed = new URL(url);
      if (!/(^|\.)(poizon\.com|dewu\.com|dewucdn\.com)$/i.test(parsed.hostname) || parsed.search) return url;
      return `${url}?${POIZON_THUMB}`;
    } catch {
      return url;
    }
  }

  private cardText(product: Source): string {
    return [
      `Name: ${product.name}`,
      product.brand ? `Brand: ${product.brand}` : null,
      product.subject ? `Category: ${product.subject}` : null,
      product.vendorCode ? `Seller article: ${product.vendorCode}` : null,
      product.options.length ? `Characteristics:\n${product.options.join('\n')}` : null,
      product.description ? `Description: ${product.description}` : null,
    ]
      .filter(Boolean)
      .join('\n');
  }

  /** One structured-output call; null on refusal / unparsable answer. */
  private async ask<T>(
    client: Anthropic,
    model: string,
    spend: Spend,
    content: Array<ImageBlock | TextBlock>,
    schema: Record<string, unknown>,
  ): Promise<T | null> {
    const isCheck = model === MODEL_CHECK;
    const response = await client.beta.messages.create({
      model,
      max_tokens: 4000,
      // Sonnet: a declined request is re-run on Anthropic's recommended fallback model
      // (Haiku 5.5 has no server-side fallback).
      ...(isCheck ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const } : {}),
      output_config: { effort: isCheck ? 'medium' : 'low', format: { type: 'json_schema', schema } },
      messages: [{ role: 'user', content }],
    });
    spend.calls.push({ model, input: response.usage.input_tokens, output: response.usage.output_tokens });
    if (response.stop_reason === 'refusal') {
      this.logger.warn('Price match: Claude declined the request');
      return null;
    }
    const text = response.content.find((b): b is Anthropic.Beta.BetaTextBlock => b.type === 'text')?.text;
    if (!text) return null;
    try {
      return JSON.parse(text) as T;
    } catch {
      return null;
    }
  }

  /** Downloads a photo and inlines it (the WB / Poizon CDNs may not be reachable from Anthropic). */
  private async image(url: string | null | undefined): Promise<ImageBlock | null> {
    if (!url) return null;
    if (!url || !/^https?:\/\//i.test(url)) return null;
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(10_000), headers: { 'User-Agent': 'Mozilla/5.0' } });
      if (!res.ok) return null;
      const type = (res.headers.get('content-type') ?? '').split(';')[0].trim();
      const mediaType =
        type === 'image/jpeg' || type === 'image/png' || type === 'image/gif' || type === 'image/webp'
          ? type
          : /\.webp(\?|$)/i.test(url)
            ? 'image/webp'
            : /\.png(\?|$)/i.test(url)
              ? 'image/png'
              : 'image/jpeg';
      const bytes = Buffer.from(await res.arrayBuffer());
      if (bytes.length === 0 || bytes.length > MAX_IMAGE_BYTES) return null;
      return { type: 'image', source: { type: 'base64', media_type: mediaType, data: bytes.toString('base64') } };
    } catch {
      return null;
    }
  }

  private async describe(product: Source, match: Match): Promise<string> {
    const settings = await this.settings.getCurrentSettings();
    const ours =
      match.item.priceCny != null
        ? match.item.priceCny * Number(settings.cnyToRub) * (1 + Number(settings.commissionPercent) / 100)
        : null;
    const lines = [
      '<b>Нашёл на Poizon</b>',
      esc(match.item.title),
      match.item.article ? `Артикул: ${esc(match.item.article)}` : null,
      '',
      ours != null
        ? `Poizon: от ¥${match.item.priceCny} ≈ <b>${rub(ours)}</b> за товар с комиссией (без доставки и пошлины)`
        : 'Poizon: цену покажет расчёт ниже',
      product.priceRub != null
        ? `${esc(product.market)}: <b>${rub(product.priceRub)}</b>`
        : product.market === 'Wildberries'
          ? 'Wildberries: цену не удалось прочитать'
          : null,
      ours != null && product.priceRub != null
        ? ours < product.priceRub
          ? `Дешевле на ${rub(product.priceRub - ours)} (до доставки)`
          : `Дороже на ${rub(ours - product.priceRub)} (до доставки)`
        : null,
      '',
      match.how === 'article'
        ? 'Совпадение: по артикулу'
        : `Совпадение: ${product.photo || product.photoUrls.length ? 'по фото и описанию' : 'по названию'}${match.note ? ` — ${esc(match.note)}` : ''}`,
      `<i>${esc(product.market)}: ${esc(product.name)}</i>`,
    ];
    return lines.filter((l) => l !== null).join('\n');
  }

  private anthropic(): Anthropic | null {
    if (this.client) return this.client;
    if (!process.env.ANTHROPIC_API_KEY) return null;
    this.client = new Anthropic();
    return this.client;
  }

  /** Short links (ozon.ru/t/…, ya.cc/…) → the full product URL (just reads the redirect). */
  private async expand(link: string): Promise<string> {
    if (!/ozon\.ru\/t\/|ya\.cc\//i.test(link)) return link;
    try {
      const res = await fetch(link, { redirect: 'manual', signal: AbortSignal.timeout(8_000) });
      await res.body?.cancel();
      return res.headers.get('location') ?? link;
    } catch {
      return link;
    }
  }

  /** A photo sent to the bot (largest size) as an inline image. */
  private async telegramPhoto(fileId: string): Promise<ImageBlock | null> {
    const token = this.config.get<string>('telegram.botToken');
    if (!token) return null;
    try {
      const res = await fetch(`https://api.telegram.org/bot${token}/getFile?file_id=${encodeURIComponent(fileId)}`, {
        signal: AbortSignal.timeout(10_000),
      });
      const body = (await res.json()) as { ok?: boolean; result?: { file_path?: string } };
      const path = body.ok ? body.result?.file_path : undefined;
      return path ? this.image(`https://api.telegram.org/file/bot${token}/${path}`) : null;
    } catch {
      return null;
    }
  }

  private async send(chatId: string, html: string): Promise<void> {
    const botToken = this.config.get<string>('telegram.botToken');
    if (!botToken) return;
    await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: 'POST',
      signal: AbortSignal.timeout(10_000),
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text: html, parse_mode: 'HTML', link_preview_options: { is_disabled: true } }),
    }).catch((error) => this.logger.warn(`Telegram send failed: ${error instanceof Error ? error.message : error}`));
  }
}
