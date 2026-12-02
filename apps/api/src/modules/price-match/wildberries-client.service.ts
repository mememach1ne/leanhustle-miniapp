import { Injectable, Logger } from '@nestjs/common';

/** What we know about a Wildberries product from its public card files. */
export interface WbProduct {
  nm: number;
  link: string;
  name: string;
  brand: string | null;
  subject: string | null;
  vendorCode: string | null;
  /** «Артикул производителя», «Модель»… — values that may be the brand's article. */
  articleHints: string[];
  /** Compact «name: value» list of the card's characteristics. */
  options: string[];
  description: string | null;
  /** Main photo (webp) on the WB CDN, full size. */
  photoUrl: string;
  /** The same photo, small (516×688) — enough for the AI check, ~4× fewer tokens. */
  photoThumbUrl: string;
  /** Last price from the price history, ₽ (the live price API refuses server IPs). */
  priceRub: number | null;
}

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const HEADERS = { 'User-Agent': UA, Accept: '*/*', Origin: 'https://www.wildberries.ru', Referer: 'https://www.wildberries.ru/' };
/** WB adds baskets as it grows (new ids sit on 48–49 in 12.2026); all are probed in parallel. */
const MAX_BASKET = 99;

/** WB product id (nm) from a link: /catalog/123456/detail.aspx, ?nm=123456, card=123456. */
export function wbArticleFromLink(link: string): number | null {
  const match =
    link.match(/wildberries\.[a-z]+\/catalog\/(\d{5,12})/i) ??
    link.match(/[?&](?:nm|card)=(\d{5,12})/i) ??
    link.match(/wb\.ru\/catalog\/(\d{5,12})/i);
  return match ? Number(match[1]) : null;
}

/**
 * Reads a Wildberries product from its public CDN files
 * (basket-NN.wbbasket.ru/vol…/part…/nm/info/ru/card.json): the JSON price API
 * (card.wb.ru) answers 403 to server IPs, the CDN doesn't. The basket number
 * depends on the product id range and changes as WB grows, so it is probed and
 * remembered per «vol».
 */
@Injectable()
export class WildberriesClientService {
  private readonly logger = new Logger(WildberriesClientService.name);
  private readonly basketByVol = new Map<number, string>();

  async getProduct(link: string): Promise<WbProduct | null> {
    const nm = wbArticleFromLink(link);
    if (!nm) return null;
    const vol = Math.floor(nm / 1e5);
    const part = Math.floor(nm / 1e3);
    const path = `vol${vol}/part${part}/${nm}`;

    const basket = await this.findBasket(vol, path);
    if (!basket) {
      this.logger.warn(`WB ${nm}: card not found on any basket`);
      return null;
    }
    const base = `https://basket-${basket}.wbbasket.ru/${path}`;
    const card = await this.json<WbCard>(`${base}/info/ru/card.json`);
    if (!card) return null;

    const options = (card.options ?? [])
      .filter((o) => o.name && o.value)
      .map((o) => ({ name: String(o.name), value: String(o.value) }));
    const articleHints = options
      .filter((o) => /артикул|модель|model|style/i.test(o.name))
      .map((o) => o.value.trim())
      .filter(Boolean);

    const history = await this.json<WbPricePoint[]>(`${base}/info/price-history.json`);
    const last = Array.isArray(history) && history.length ? history[history.length - 1] : null;
    const priceRub = last?.price?.RUB ? Math.round(last.price.RUB / 100) : null;

    return {
      nm,
      link: `https://www.wildberries.ru/catalog/${nm}/detail.aspx`,
      name: card.imt_name ?? card.subj_name ?? `Товар ${nm}`,
      brand: card.selling?.brand_name ?? null,
      subject: card.subj_name ?? null,
      vendorCode: card.vendor_code?.trim() || null,
      articleHints,
      options: options.slice(0, 25).map((o) => `${o.name}: ${o.value}`),
      description: card.description ? card.description.slice(0, 1200) : null,
      photoUrl: `${base}/images/big/1.webp`,
      photoThumbUrl: `${base}/images/c516x688/1.webp`,
      priceRub,
    };
  }

  /** Probes basket-01…99 in parallel (a HEAD-like GET of card.json); the winner is cached per vol. */
  private async findBasket(vol: number, path: string): Promise<string | null> {
    const cached = this.basketByVol.get(vol);
    if (cached && (await this.exists(`https://basket-${cached}.wbbasket.ru/${path}/info/ru/card.json`))) return cached;

    const ids = Array.from({ length: MAX_BASKET }, (_, i) => String(i + 1).padStart(2, '0'));
    const hits = await Promise.all(
      ids.map(async (id) => ((await this.exists(`https://basket-${id}.wbbasket.ru/${path}/info/ru/card.json`)) ? id : null)),
    );
    const found = hits.find(Boolean) ?? null;
    if (found) this.basketByVol.set(vol, found);
    return found;
  }

  private async exists(url: string): Promise<boolean> {
    try {
      const res = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(8_000) });
      await res.body?.cancel();
      return res.ok;
    } catch {
      return false;
    }
  }

  private async json<T>(url: string): Promise<T | null> {
    try {
      const res = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(10_000) });
      if (!res.ok) return null;
      return (await res.json()) as T;
    } catch {
      return null;
    }
  }
}

interface WbCard {
  imt_name?: string;
  subj_name?: string;
  vendor_code?: string;
  description?: string;
  selling?: { brand_name?: string };
  options?: Array<{ name?: unknown; value?: unknown }>;
}

interface WbPricePoint {
  dt?: number;
  price?: { RUB?: number };
}
