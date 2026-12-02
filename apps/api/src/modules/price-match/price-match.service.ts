import Anthropic from '@anthropic-ai/sdk';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { PrismaService } from '../../prisma/prisma.service';
import { type CatalogEngineItem, CatalogEngineClientService } from '../catalog/services/catalog-engine-client.service';
import { ChatCalcService } from '../chat-calc/chat-calc.service';
import { SettingsService } from '../settings/settings.service';
import { type WbProduct, wbArticleFromLink, WildberriesClientService } from './wildberries-client.service';

/** Claude model for building the Poizon query and checking candidate photos. */
const MODEL = 'claude-opus-5-5';
const MAX_CANDIDATES = 8;
const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const LINK_RE = /https?:\/\/[^\s<>"']+/gi;
const OTHER_RU_MARKETS = /(ozon\.ru|market\.yandex\.|ya\.cc|megamarket\.ru|lamoda\.ru|aliexpress\.ru)/i;

type ImageBlock = Anthropic.Beta.BetaImageBlockParam;
type TextBlock = Anthropic.Beta.BetaTextBlockParam;

interface Match {
  item: CatalogEngineItem;
  how: 'article' | 'photo';
  note?: string;
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const rub = (n: number) => `${new Intl.NumberFormat('ru-RU').format(Math.round(n))} ₽`;
/** Articles compare without spaces / dashes / case: «DD1391 100» = «dd1391-100». */
const normArticle = (s: string) => s.toUpperCase().replace(/[\s\-_./]/g, '');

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
  private client: Anthropic | null = null;

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(ConfigService) private readonly config: ConfigService,
    @Inject(WildberriesClientService) private readonly wb: WildberriesClientService,
    @Inject(CatalogEngineClientService) private readonly engine: CatalogEngineClientService,
    @Inject(SettingsService) private readonly settings: SettingsService,
    @Inject(ChatCalcService) private readonly calc: ChatCalcService,
  ) {}

  /** A message from the bot. Only the owner's messages with WB (or other RU marketplace) links are taken. */
  async intake(input: {
    telegramId: string;
    chatId: string;
    text: string;
    username?: string;
    firstName?: string;
    lastName?: string;
  }): Promise<{ handled: boolean }> {
    const links = input.text.match(LINK_RE) ?? [];
    const wbLink = links.find((l) => wbArticleFromLink(l));
    const otherLink = links.find((l) => OTHER_RU_MARKETS.test(l));
    if (!wbLink && !otherLink) return { handled: false };

    const owner = await this.prisma.staffAccount.findFirst({
      where: { telegramId: input.telegramId, isOwner: true, isActive: true },
      select: { id: true },
    });
    if (!owner) return { handled: false };

    if (!wbLink) {
      await this.send(input.chatId, 'Пока проверяю только ссылки Wildberries.');
      return { handled: true };
    }
    if (this.running.has(input.chatId)) {
      await this.send(input.chatId, 'Ещё ищу предыдущий товар — пришлите ссылку через минуту.');
      return { handled: true };
    }
    this.running.add(input.chatId);
    await this.send(input.chatId, 'Ищу этот товар на Poizon… Обычно до минуты.');
    void this.run(wbLink, input).finally(() => this.running.delete(input.chatId));
    return { handled: true };
  }

  private async run(
    link: string,
    input: { telegramId: string; chatId: string; username?: string; firstName?: string; lastName?: string },
  ): Promise<void> {
    try {
      const product = await this.wb.getProduct(link);
      if (!product) {
        await this.send(input.chatId, 'Не получилось открыть этот товар на Wildberries. Проверьте ссылку.');
        return;
      }
      const match = await this.findOnPoizon(product);
      if (!match && !this.anthropic()) {
        // Without the key only the article search ran — «нет» would be misleading.
        await this.send(
          input.chatId,
          'По артикулу на Poizon не нашёл, а сверка по фото выключена: на сервере нет ключа ANTHROPIC_API_KEY.',
        );
        return;
      }
      if (!match) {
        await this.send(input.chatId, `На Poizon такого товара нет.\n\n<i>WB: ${esc(product.name)}</i>`);
        return;
      }
      await this.send(input.chatId, await this.describe(product, match));
      // The usual «Расчёт» card: sizes with prices, delivery to the city, «Оформить».
      await this.calc.intake({
        telegramId: input.telegramId,
        chatId: input.chatId,
        text: `https://www.poizon.com/product/detail?spuId=${encodeURIComponent(match.item.spuId)}`,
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

  private async findOnPoizon(product: WbProduct): Promise<Match | null> {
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
    const wbPhoto = await this.image(product.photoUrl);
    const query = await this.buildQuery(client, product, wbPhoto);
    if (!query) return null;
    remember((await this.engine.search(query).catch(() => [] as CatalogEngineItem[])).slice(0, MAX_CANDIDATES));

    const candidates = [...seen.values()].slice(0, MAX_CANDIDATES);
    if (candidates.length === 0) return null;
    return this.pickSame(client, product, wbPhoto, candidates);
  }

  private articleCandidates(product: WbProduct): string[] {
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

  private async buildQuery(client: Anthropic, product: WbProduct, photo: ImageBlock | null): Promise<string | null> {
    const result = await this.ask<{ query: string | null }>(
      client,
      [
        ...(photo ? [photo] : []),
        {
          type: 'text',
          text: [
            'A product card from the Russian marketplace Wildberries is below (and its main photo above, if present).',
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
    product: WbProduct,
    wbPhoto: ImageBlock | null,
    candidates: CatalogEngineItem[],
  ): Promise<Match | null> {
    const content: Array<ImageBlock | TextBlock> = [
      { type: 'text', text: `Product A — from Wildberries:\n${this.cardText(product)}` },
      ...(wbPhoto ? [wbPhoto] : []),
    ];
    const images = await Promise.all(candidates.map((c) => this.image(c.image)));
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
        'reason: one short sentence in Russian.',
      ].join('\n'),
    });

    const result = await this.ask<{ index: number | null; confidence: 'high' | 'medium' | 'low'; reason: string }>(
      client,
      content,
      {
        type: 'object',
        properties: {
          index: { type: ['integer', 'null'] },
          confidence: { type: 'string', enum: ['high', 'medium', 'low'] },
          reason: { type: 'string' },
        },
        required: ['index', 'confidence', 'reason'],
        additionalProperties: false,
      },
    );
    if (!result || result.index === null || result.confidence !== 'high') return null;
    const item = candidates[result.index];
    return item ? { item, how: 'photo', note: result.reason } : null;
  }

  private cardText(product: WbProduct): string {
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
    content: Array<ImageBlock | TextBlock>,
    schema: Record<string, unknown>,
  ): Promise<T | null> {
    const response = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 4000,
      betas: ['server-side-fallback-2026-07-01'],
      // A declined request is re-run on Anthropic's recommended fallback model.
      fallbacks: 'default',
      output_config: { effort: 'low', format: { type: 'json_schema', schema } },
      messages: [{ role: 'user', content }],
    });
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

  private async describe(product: WbProduct, match: Match): Promise<string> {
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
      product.priceRub != null ? `Wildberries: <b>${rub(product.priceRub)}</b>` : 'Wildberries: цену не удалось прочитать',
      ours != null && product.priceRub != null
        ? ours < product.priceRub
          ? `Дешевле на ${rub(product.priceRub - ours)} (до доставки)`
          : `Дороже на ${rub(ours - product.priceRub)} (до доставки)`
        : null,
      '',
      match.how === 'article'
        ? 'Совпадение: по артикулу'
        : `Совпадение: по фото и описанию${match.note ? ` — ${esc(match.note)}` : ''}`,
      `<i>WB: ${esc(product.name)}</i>`,
    ];
    return lines.filter((l) => l !== null).join('\n');
  }

  private anthropic(): Anthropic | null {
    if (this.client) return this.client;
    if (!process.env.ANTHROPIC_API_KEY) return null;
    this.client = new Anthropic();
    return this.client;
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
