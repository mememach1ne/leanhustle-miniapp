import type {
  DewuProductSku,
  DewuResolvedProduct,
  PriceRangeYuan,
  SkuPriceStatus,
} from '../interfaces/product.interface';

/** What staff should check before buying an item: the client typed the price / stock isn't confirmed. */
export type ItemPriceNote = 'client_price' | 'stock_unconfirmed';

/** How far from the other sizes a typed price may be before we ask to check it. */
const OUTLIER = 0.3;

/** Status of a size; data without the field behaves as before (no price = out of stock). */
export function skuPriceStatus(sku: Pick<DewuProductSku, 'priceStatus' | 'isAvailable'>): SkuPriceStatus {
  return sku.priceStatus ?? (sku.isAvailable ? 'exact' : 'no_offers');
}

/** Prices of the product's sizes: from the engine, else from the priced sizes. */
export function priceRangeOf(
  product: Pick<DewuResolvedProduct, 'skus' | 'priceRangeYuan'>,
): PriceRangeYuan | null {
  if (product.priceRangeYuan) return product.priceRangeYuan;
  const prices = product.skus.flatMap((s) => (s.isAvailable && s.priceYuan ? [s.priceYuan] : []));
  return prices.length ? { min: Math.min(...prices), max: Math.max(...prices) } : null;
}

/** «450–466» */
export function formatPriceRange({ min, max }: PriceRangeYuan): string {
  const [from, to] = [Math.round(min), Math.round(max)];
  return from === to ? String(from) : `${from}–${to}`;
}

export function isPriceOutlier(priceYuan: number, range: PriceRangeYuan): boolean {
  return priceYuan < range.min * (1 - OUTLIER) || priceYuan > range.max * (1 + OUTLIER);
}

/** Staff line about an order item, null when there's nothing to check. */
export function itemPriceNoteText(item: {
  priceNote?: string | null;
  priceRange?: string | null;
}): string | null {
  if (item.priceNote === 'stock_unconfirmed') return 'Проверить наличие размера';
  if (item.priceNote !== 'client_price') return null;
  return item.priceRange
    ? `Цену ввёл клиент, проверьте: другие размеры ¥${item.priceRange}`
    : 'Цену ввёл клиент';
}
