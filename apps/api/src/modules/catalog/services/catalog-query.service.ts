import Anthropic from '@anthropic-ai/sdk';
import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Prisma } from '@prisma/client';

import { PrismaService } from '../../../prisma/prisma.service';
import { CATALOG_BRANDS, detectBrand, RU_BRAND_WORDS } from '../data/catalog-brands';

/**
 * What a shop query means, ready for SQL: every group must match the card's
 * search_text (title + article + brand, lowercase) by one of its
 * alternatives. `engineQuery` is the English query for Poizon itself (the
 * live fallback) — Poizon only understands English.
 */
export interface ParsedQuery {
  groups: string[][];
  brand: string | null;
  article: string | null;
  maxUsd: number | null;
  engineQuery: string;
  /** Human-readable, Russian: «Nike · кроссовки · белые · до $120». */
  understood: string;
}

const MODEL = 'claude-haiku-5-5';

/** Russian product words → alternatives found in Poizon (English) titles + a Russian label. */
const TYPE_WORDS: Array<{ ru: RegExp; alts: string[]; en: string; label: string }> = [
  {
    ru: /^(кроссовк|кросы|кросс|кроссы|снике)/,
    alts: ['sneaker', 'shoes', 'trainer'],
    en: 'sneakers',
    label: 'кроссовки',
  },
  { ru: /^(кед)/, alts: ['canvas', 'sneaker', 'shoes'], en: 'canvas shoes', label: 'кеды' },
  { ru: /^(ботин|сапог|берц)/, alts: ['boot'], en: 'boots', label: 'ботинки' },
  {
    ru: /^(шлеп|шлёп|тапк|тапоч|сланц|слайд)/,
    alts: ['slide', 'slipper', 'sandal', 'flip'],
    en: 'slides',
    label: 'шлёпанцы',
  },
  { ru: /^(сандал|босонож)/, alts: ['sandal'], en: 'sandals', label: 'сандалии' },
  {
    ru: /^(пухов)/,
    alts: ['down jacket', 'down', 'puffer', 'padded'],
    en: 'down jacket',
    label: 'пуховик',
  },
  {
    ru: /^(куртк|ветровк|бомбер|парк)/,
    alts: ['jacket', 'windbreaker', 'coat', 'parka'],
    en: 'jacket',
    label: 'куртка',
  },
  { ru: /^(худи|толстовк)/, alts: ['hoodie', 'hooded', 'sweatshirt'], en: 'hoodie', label: 'худи' },
  { ru: /^(свитшот)/, alts: ['sweatshirt', 'crew'], en: 'sweatshirt', label: 'свитшот' },
  {
    ru: /^(свитер|кардиган|джемпер)/,
    alts: ['sweater', 'knit', 'cardigan'],
    en: 'sweater',
    label: 'свитер',
  },
  {
    ru: /^(футбол|майк)/,
    alts: ['t-shirt', 'tee', 'short sleeve', 'shirt'],
    en: 't-shirt',
    label: 'футболка',
  },
  { ru: /^(лонгслив)/, alts: ['long sleeve'], en: 'long sleeve', label: 'лонгслив' },
  { ru: /^(рубашк)/, alts: ['shirt'], en: 'shirt', label: 'рубашка' },
  { ru: /^(поло)$/, alts: ['polo'], en: 'polo', label: 'поло' },
  {
    ru: /^(штан|брюк|джоггер|спортивк)/,
    alts: ['pants', 'trousers', 'sweatpants', 'jogger'],
    en: 'pants',
    label: 'штаны',
  },
  { ru: /^(джинс)/, alts: ['jeans', 'denim'], en: 'jeans', label: 'джинсы' },
  { ru: /^(шорт)/, alts: ['shorts'], en: 'shorts', label: 'шорты' },
  { ru: /^(кепк|бейсболк)/, alts: ['cap', 'baseball', 'hat'], en: 'cap', label: 'кепка' },
  { ru: /^(шапк|бини)/, alts: ['beanie', 'knit hat', 'hat'], en: 'beanie', label: 'шапка' },
  { ru: /^(панам)/, alts: ['bucket', 'hat'], en: 'bucket hat', label: 'панама' },
  { ru: /^(сумк|шоппер)/, alts: ['bag', 'tote'], en: 'bag', label: 'сумка' },
  { ru: /^(рюкзак)/, alts: ['backpack'], en: 'backpack', label: 'рюкзак' },
  {
    ru: /^(кошел|бумажник|картхолдер)/,
    alts: ['wallet', 'card holder'],
    en: 'wallet',
    label: 'кошелёк',
  },
  { ru: /^(ремен|ремн|пояс)/, alts: ['belt'], en: 'belt', label: 'ремень' },
  { ru: /^(часы)$/, alts: ['watch'], en: 'watch', label: 'часы' },
  {
    ru: /^(очк)/,
    alts: ['glasses', 'sunglasses', 'eyewear', 'goggles'],
    en: 'sunglasses',
    label: 'очки',
  },
  { ru: /^(носк|носоч)/, alts: ['socks'], en: 'socks', label: 'носки' },
  {
    ru: /^(духи|парфюм|туалетн)/,
    alts: ['perfume', 'edp', 'edt', 'eau de'],
    en: 'perfume',
    label: 'парфюм',
  },
  {
    ru: /^(наушник)/,
    alts: ['headphone', 'earbud', 'earphone', 'airpods'],
    en: 'headphones',
    label: 'наушники',
  },
  { ru: /^(жилет|жилетк)/, alts: ['vest', 'gilet'], en: 'vest', label: 'жилет' },
  { ru: /^(плать)/, alts: ['dress'], en: 'dress', label: 'платье' },
  { ru: /^(юбк)/, alts: ['skirt'], en: 'skirt', label: 'юбка' },
  { ru: /^(перчат|варежк)/, alts: ['gloves'], en: 'gloves', label: 'перчатки' },
  { ru: /^(шарф)/, alts: ['scarf'], en: 'scarf', label: 'шарф' },
  { ru: /^(костюм)/, alts: ['set', 'suit', 'tracksuit'], en: 'tracksuit', label: 'костюм' },
];

const COLOR_WORDS: Array<{ ru: RegExp; alts: string[]; en: string; label: string }> = [
  { ru: /^бел/, alts: ['white', 'sail', 'ivory'], en: 'white', label: 'белые' },
  { ru: /^ч[её]рн/, alts: ['black'], en: 'black', label: 'чёрные' },
  { ru: /^сер/, alts: ['grey', 'gray', 'silver'], en: 'grey', label: 'серые' },
  { ru: /^красн/, alts: ['red'], en: 'red', label: 'красные' },
  { ru: /^(син|голуб)/, alts: ['blue', 'navy'], en: 'blue', label: 'синие' },
  { ru: /^зел[её]н/, alts: ['green', 'olive'], en: 'green', label: 'зелёные' },
  { ru: /^беж/, alts: ['beige', 'cream', 'sand', 'khaki', 'tan'], en: 'beige', label: 'бежевые' },
  { ru: /^коричн/, alts: ['brown', 'mocha', 'chocolate'], en: 'brown', label: 'коричневые' },
  { ru: /^розов/, alts: ['pink'], en: 'pink', label: 'розовые' },
  { ru: /^ж[её]лт/, alts: ['yellow'], en: 'yellow', label: 'жёлтые' },
  { ru: /^оранж/, alts: ['orange'], en: 'orange', label: 'оранжевые' },
  { ru: /^(фиолет|сирен)/, alts: ['purple', 'violet', 'lilac'], en: 'purple', label: 'фиолетовые' },
  { ru: /^хаки/, alts: ['khaki', 'olive'], en: 'khaki', label: 'хаки' },
];

/** Model names typed in Russian. */
const MODEL_WORDS: Array<{ ru: RegExp; en: string }> = [
  { ru: /^данк/, en: 'dunk' },
  { ru: /^форс/, en: 'air force' },
  { ru: /^(эир|аир|эйр)$/, en: 'air' },
  { ru: /^макс/, en: 'max' },
  { ru: /^самб/, en: 'samba' },
  { ru: /^газел/, en: 'gazelle' },
  { ru: /^кампус/, en: 'campus' },
  { ru: /^спешиал/, en: 'spezial' },
  { ru: /^суперстар/, en: 'superstar' },
  { ru: /^блейзер/, en: 'blazer' },
  { ru: /^кортез/, en: 'cortez' },
  { ru: /^(низк|лоу)/, en: 'low' },
  { ru: /^(высок|хай)/, en: 'high' },
  { ru: /^панд/, en: 'panda' },
  { ru: /^нупс|^нуптс/, en: 'nuptse' },
];

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[«»"'`’,;:!?()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
const hasCyrillic = (s: string) => /[а-я]/i.test(s);
/** A brand article: letters+digits like DD1391-100, MR530SG, FD9064-011. */
const ARTICLE_RE = /^(?=.*\d)(?=.*[a-z])[a-z0-9]{2,10}[- ]?[a-z0-9]{2,6}$/i;

/**
 * Turns what the client typed (Russian, translit, typos, an article) into a
 * search over our catalog. A dictionary covers the usual words for free;
 * anything left in Russian goes to Claude Haiku once — the parse is cached in
 * catalog_query_cache, so the same query never costs twice.
 */
@Injectable()
export class CatalogQueryService {
  private readonly logger = new Logger(CatalogQueryService.name);
  private client: Anthropic | null = null;

  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async parse(raw: string, usdRub: number): Promise<ParsedQuery> {
    const q = norm(raw).slice(0, 200);
    const empty: ParsedQuery = {
      groups: [],
      brand: null,
      article: null,
      maxUsd: null,
      engineQuery: '',
      understood: '',
    };
    if (!q) return empty;

    // An article alone («DD1391-100») — exact lookup.
    const firstToken = q.split(' ')[0];
    if (
      ARTICLE_RE.test(q.replace(/\s+/g, '')) &&
      /\d{3}/.test(q) &&
      q.split(' ').length <= 2 &&
      /\d/.test(firstToken) &&
      /[a-z]/i.test(firstToken)
    ) {
      const article = q.toUpperCase();
      return { ...empty, article, engineQuery: article, understood: `артикул ${article}` };
    }

    const cached = await this.prisma.catalogQueryCache
      .findUnique({ where: { query: q } })
      .catch(() => null);
    if (cached) return cached.parsed as unknown as ParsedQuery;

    const parsed = await this.parseFresh(q, usdRub);
    await this.prisma.catalogQueryCache
      .upsert({
        where: { query: q },
        create: { query: q, parsed: parsed as unknown as Prisma.InputJsonValue },
        update: { parsed: parsed as unknown as Prisma.InputJsonValue },
      })
      .catch(() => undefined);
    return parsed;
  }

  private async parseFresh(q: string, usdRub: number): Promise<ParsedQuery> {
    let text = ` ${q} `;
    const groups: string[][] = [];
    const en: string[] = [];
    const labels: string[] = [];
    let brand: string | null = null;
    let maxUsd: number | null = null;

    // Price: «до 10000», «до 10 тыс», «до 120$», «дешевле 80 долларов».
    const price = text.match(
      /(?:до|дешевле|не дороже|меньше)\s+(\d+(?:[.,]\d+)?)\s*(тыс\S*|к(?=\s)|k(?=\s))?\s*(\$|долл\S*|usd|р(?=\s)|руб\S*|₽)?/,
    );
    if (price) {
      let value = Number(price[1].replace(',', '.')) * (price[2] ? 1000 : 1);
      const isUsd =
        Boolean(price[3] && /\$|долл|usd/.test(price[3])) || (!price[3] && value < 1000);
      if (!isUsd) value = value / usdRub;
      maxUsd = Math.round(value);
      labels.push(`до $${maxUsd}`);
      text = text.replace(price[0], ' ');
    }

    // Brand: Russian spelling or the English name.
    for (const { word, brand: b } of RU_BRAND_WORDS) {
      const re = new RegExp(`(^|\\s)${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\s|$)`);
      if (re.test(text)) {
        brand = b;
        text = text.replace(re, ' ');
        break;
      }
    }
    if (!brand) {
      const found = detectBrand(text);
      if (found) {
        brand = found;
        const entry = CATALOG_BRANDS.find((b) => b.name === found);
        for (const alias of [found, ...(entry?.aliases ?? [])]) {
          text = text.replace(
            new RegExp(
              `(^|\\s)${alias.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\s|$)`,
            ),
            ' ',
          );
        }
      }
    }

    // Dictionary words.
    const rest: string[] = [];
    let typeLabel: string | null = null;
    const colorLabels: string[] = [];
    const modelLabels: string[] = [];
    for (const word of text.split(' ').filter(Boolean)) {
      const type = TYPE_WORDS.find((t) => t.ru.test(word));
      if (type) {
        groups.push(type.alts);
        en.push(type.en);
        typeLabel = type.label;
        continue;
      }
      const color = COLOR_WORDS.find((c) => c.ru.test(word));
      if (color) {
        groups.push(color.alts);
        en.push(color.en);
        colorLabels.push(color.label);
        continue;
      }
      const model = MODEL_WORDS.find((m) => m.ru.test(word));
      if (model) {
        modelLabels.push(model.en.replace(/(^|\s)\w/g, (c) => c.toUpperCase()));
        for (const part of model.en.split(' ')) groups.push([part]);
        en.push(model.en);
        continue;
      }
      // Small Russian filler words don't matter.
      if (/^(и|в|на|для|с|из|мужск\S*|женск\S*|детск\S*|оригинал\S*|новы\S*|модн\S*)$/.test(word))
        continue;
      rest.push(word);
    }

    // Anything still in Russian → Claude (rare: unusual words, translit model names).
    if (rest.some(hasCyrillic)) {
      const ai = await this.askClaude(rest.join(' '), brand).catch((error) => {
        this.logger.warn(
          `Query parse failed for «${q}»: ${error instanceof Error ? error.message : error}`,
        );
        return null;
      });
      if (ai) {
        if (!brand && ai.brand)
          brand =
            CATALOG_BRANDS.find((b) => b.name.toLowerCase() === ai.brand!.toLowerCase())?.name ??
            ai.brand;
        for (const term of ai.terms) {
          groups.push(term.alternatives.map((a) => a.toLowerCase()).filter(Boolean));
          en.push(term.alternatives[0]);
        }
        if (ai.label) labels.unshift(ai.label);
      }
      rest.splice(0, rest.length, ...rest.filter((w) => !hasCyrillic(w)));
    }
    for (const word of rest) {
      groups.push([word]);
      en.push(word);
    }

    if (brand) {
      const entry = CATALOG_BRANDS.find((b) => b.name === brand);
      groups.unshift([brand, ...(entry?.aliases ?? [])].map((a) => a.toLowerCase()));
    }
    const understood = [
      [brand, ...modelLabels].filter(Boolean).join(' '),
      typeLabel,
      ...colorLabels,
      ...labels,
    ]
      .filter(Boolean)
      .join(' · ');
    return {
      groups: groups.filter((g) => g.length > 0),
      brand,
      article: null,
      maxUsd,
      engineQuery: [brand, ...en].filter(Boolean).join(' ').slice(0, 80),
      understood,
    };
  }

  private async askClaude(
    words: string,
    brand: string | null,
  ): Promise<{
    brand: string | null;
    terms: Array<{ alternatives: string[] }>;
    label: string | null;
  } | null> {
    const client = this.anthropic();
    if (!client) return null;
    const schema = {
      type: 'object',
      properties: {
        brand: { type: ['string', 'null'] },
        terms: {
          type: 'array',
          items: {
            type: 'object',
            properties: { alternatives: { type: 'array', items: { type: 'string' } } },
            required: ['alternatives'],
            additionalProperties: false,
          },
        },
        label: { type: ['string', 'null'] },
      },
      required: ['brand', 'terms', 'label'],
      additionalProperties: false,
    };
    const response = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 600,
      output_config: { effort: 'low', format: { type: 'json_schema', schema } },
      messages: [
        {
          role: 'user',
          content: [
            'A shopper in Russia typed words into a search box of a shop selling Poizon (Dewu) products.',
            "Product titles in the shop are in English, e.g. \"Nike Dunk Low 'Panda' Men's Skate Shoes, Black/White\".",
            brand
              ? `The brand is already known: ${brand}.`
              : 'Detect the brand if the words name one (brand: its usual English name), else null.',
            'Translate the remaining words into English title words. Each term is one thing the title must contain,',
            'with 1-4 alternative spellings as they appear in English titles (lowercase), e.g. «пуховик» →',
            '["down jacket","puffer","padded"], «вомеро» → ["vomero"], «найк данк» → brand Nike + ["dunk"].',
            'Skip filler words (for, men, original, new). label: the query in short Russian, e.g. «Nike Vomero 5».',
            '',
            `Words: ${words}`,
          ].join('\n'),
        },
      ],
    });
    const text = response.content.find(
      (b): b is Anthropic.Beta.BetaTextBlock => b.type === 'text',
    )?.text;
    this.logger.log(
      `Query parse «${words}» · Haiku ${response.usage.input_tokens}/${response.usage.output_tokens}`,
    );
    if (!text) return null;
    return JSON.parse(text);
  }

  private anthropic(): Anthropic | null {
    if (this.client) return this.client;
    if (!process.env.ANTHROPIC_API_KEY) return null;
    this.client = new Anthropic();
    return this.client;
  }
}
