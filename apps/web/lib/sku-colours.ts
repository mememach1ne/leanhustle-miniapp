import type { DewuProductSku, DewuResolvedProduct } from '@lean-poizon/shared';
import { skuPriceStatus } from '@lean-poizon/shared';

/** One colourway of a product and its sizes. */
export interface ColourGroup {
  key: string;
  label: string;
  image?: string;
  skus: DewuProductSku[];
  /** Sizes that can be ordered (priced or with a price to clarify). */
  orderable: number;
  /** Cheapest priced size, ¥ (null — none priced). */
  minPrice: number | null;
}

/**
 * Colourways of a product (the mapper puts the colour into `version` only when
 * sizes differ in it). Fewer than two → [] and the sizes are shown as before.
 */
export function colourGroups(product: DewuResolvedProduct): ColourGroup[] {
  const groups = new Map<string, ColourGroup>();
  for (const sku of product.skus) {
    const key = sku.version ?? '';
    const group = groups.get(key) ?? {
      key,
      label: sku.version ?? 'Другие',
      image: sku.image ?? product.mainImage,
      skus: [],
      orderable: 0,
      minPrice: null,
    };
    group.skus.push(sku);
    if (skuPriceStatus(sku) !== 'no_offers') group.orderable += 1;
    if (sku.isAvailable && sku.priceYuan !== null) {
      group.minPrice = group.minPrice === null ? sku.priceYuan : Math.min(group.minPrice, sku.priceYuan);
    }
    groups.set(key, group);
  }
  return groups.size > 1 ? [...groups.values()] : [];
}

/** The size to pre-select in a colour: the first priced one. */
export const firstPricedSku = (group: ColourGroup): DewuProductSku | undefined =>
  group.skus.find((sku) => sku.isAvailable);
