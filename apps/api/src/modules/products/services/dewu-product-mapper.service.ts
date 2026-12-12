import type {
  DewuProductSku,
  DewuResolvedProduct,
  PriceRangeYuan,
  ProductImage,
  SkuPriceStatus,
} from '@lean-poizon/shared';
import { Injectable, Logger } from '@nestjs/common';

import { productResolveError } from '../product-resolve-error';
import type { DewuApiRawProductResponse } from './dewu-api-client.service';

type DewuApiRawProductData = NonNullable<DewuApiRawProductResponse['data']>;

type SaleAttr = NonNullable<NonNullable<DewuApiRawProductData['skuList']>[number]['saleAttr']>[number];

const isSize = (attr: SaleAttr) => attr.enName === 'Size' || attr.cnName === '尺码';

/** Colour and the like next to the size («Washed Black» of «S»); none when there's no size attribute. */
const colourOf = (attrs: SaleAttr[], sizeAttr = attrs.find(isSize)): string | undefined =>
  sizeAttr
    ? attrs
        .filter((attr) => attr !== sizeAttr && attr.enName !== 'Version' && attr.cnName !== '版本')
        .map((attr) => attr.enValue ?? attr.cnValue)
        .filter((value): value is string => Boolean(value && value.trim()))
        .join(' / ') || undefined
    : undefined;

/** GLOBAL price in fen → our price in yuan (+¥2). */
const fenToYuan = (fen: number) => Number((fen / 100 + 2).toFixed(2));

/** Always set, so a cached product without it is known to be an old record. */
const toPriceStatus = (raw: string | undefined, hasPrice: boolean): SkuPriceStatus => {
  if (hasPrice) return raw === 'stock_unconfirmed' ? 'stock_unconfirmed' : 'exact';
  // An older engine sends no status: no price meant «Нет в наличии».
  return raw === undefined || raw === 'no_offers' ? 'no_offers' : 'price_unknown';
};

const toPriceRange = (data: DewuApiRawProductData): PriceRangeYuan | undefined => {
  const min = Number(data.minPriceFen);
  const max = Number(data.maxPriceFen);
  return min > 0 && max >= min ? { min: fenToYuan(min), max: fenToYuan(max) } : undefined;
};

@Injectable()
export class DewuProductMapperService {
  private readonly logger = new Logger(DewuProductMapperService.name);

  mapProduct(
    payload: DewuApiRawProductResponse,
    resolvedLink: { originalLink: string; resolvedUrl: string; dwSpuId: string },
  ): DewuResolvedProduct {
    // Many product categories (watches, rings, some jewelry) come back as
    // code:200 with data:null because the portal doesn't expose them.
    // Activate manual mode with an explanation instead of surfacing the raw
    // "success" / "ok" msg to the customer.
    if (!payload.data) {
      this.logger.warn(`Engine returned no data for dwSpuId=${resolvedLink.dwSpuId}`);
      throw productResolveError('PRODUCT_UNPARSEABLE');
    }

    let product: DewuResolvedProduct;
    try {
      product = this.buildProduct(payload.data, resolvedLink);
    } catch (error) {
      // Unexpected card shape — report it as a product-level problem rather
      // than a 500 that the UI would read as an outage.
      this.logger.warn(`Failed to map dwSpuId=${resolvedLink.dwSpuId}`, {
        error: error instanceof Error ? error.message : String(error),
      });
      throw productResolveError('PRODUCT_UNPARSEABLE');
    }

    // No priced SKU: with statuses from the engine the card still makes sense
    // (the client types the price, or sees it's out of stock); without them —
    // a dead card is worse than manual mode.
    const hasStatuses = (payload.data.skuList ?? []).some((sku) => sku.priceStatus);
    if (product.availableSkus.length === 0 && !hasStatuses) {
      this.logger.warn(
        `No purchasable SKUs for dwSpuId=${resolvedLink.dwSpuId} (skus=${product.skus.length})`,
      );
      throw productResolveError('PRODUCT_UNPARSEABLE');
    }

    return product;
  }

  private buildProduct(
    data: DewuApiRawProductData,
    resolvedLink: { originalLink: string; resolvedUrl: string; dwSpuId: string },
  ): DewuResolvedProduct {
    // Attributes that differ between the options — the same «White» on every one says nothing.
    const valuesByName = new Map<string, Set<string>>();
    for (const sku of data.skuList ?? []) {
      for (const attr of sku.saleAttr ?? []) {
        const name = attr.enName ?? attr.cnName ?? '';
        const set = valuesByName.get(name) ?? new Set<string>();
        set.add(attr.enValue ?? attr.cnValue ?? '');
        valuesByName.set(name, set);
      }
    }
    const varies = (attr: SaleAttr) => (valuesByName.get(attr.enName ?? attr.cnName ?? '')?.size ?? 0) > 1;

    const skus = (data.skuList ?? []).map((sku) => {
      const attrs = sku.saleAttr ?? [];
      const sizeAttr = attrs.find(isSize);
      const versionAttr = attrs.find((attr) => attr.enName === 'Version' || attr.cnName === '版本');

      // Poizon products beyond clothing/footwear use different saleAttr
      // schemes — backpacks have Model/Color, perfumes have Volume in ml,
      // electronics have Capacity. Concatenate every attribute value so
      // the customer sees the real SKU description ("100ml", "Black / 30L",
      // "EU 42") instead of a bogus "Unknown size".
      const shown = attrs.some(varies) ? attrs.filter(varies) : attrs;
      const variantLabel =
        shown
          .map((attr) => attr.enValue ?? attr.cnValue)
          .filter((value): value is string => Boolean(value && value.trim()))
          .join(' / ') || 'Стандартный вариант';

      const minBidPrice = Number(sku.minBidPrice ?? 0);
      const isAvailable = Number.isFinite(minBidPrice) && minBidPrice > 0;

      return {
        dwSkuId: String(sku.dwSkuId),
        size: sizeAttr?.enValue ?? sizeAttr?.cnValue ?? variantLabel,
        version: versionAttr?.enValue ?? versionAttr?.cnValue ?? colourOf(attrs, sizeAttr),
        minBidPrice,
        isAvailable,
        priceYuan: isAvailable ? fenToYuan(minBidPrice) : null,
        priceStatus: toPriceStatus(sku.priceStatus, isAvailable),
        image: sku.image || data.image || undefined,
      } satisfies DewuProductSku;
    });

    // A colour that every size has says nothing — show it only when there are several.
    if (new Set(skus.map((sku) => sku.version)).size === 1) {
      skus.forEach((sku) => {
        if (sku.version && sku.version === colourOf(data.skuList?.[0]?.saleAttr ?? [])) sku.version = undefined;
      });
    }

    const gallery: ProductImage[] = (data.baseImage ?? []).filter(Boolean).map((url) => ({ url }));

    return {
      originalLink: resolvedLink.originalLink,
      resolvedUrl: resolvedLink.resolvedUrl,
      dwSpuId: String(data.dwSpuId),
      title: data.distSpuTitle || data.dwSpuTitle || '',
      titleCn: (data as { titleRaw?: string }).titleRaw || undefined,
      brand: data.distBrandName,
      mainImage: data.image,
      gallery,
      categoryL1: data.distCategoryl1Name,
      categoryL2: data.distCategoryl2Name,
      categoryL3: data.distCategoryl3Name,
      sizeChart: data.sizeChart || undefined,
      skus,
      availableSkus: skus.filter((sku) => sku.isAvailable),
      variantKind: (data.skuList ?? []).some((sku) => (sku.saleAttr ?? []).some(isSize)) ? 'size' : 'variant',
      priceRangeYuan: toPriceRange(data),
    };
  }
}
