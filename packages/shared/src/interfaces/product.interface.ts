export interface ProductImage {
  url: string;
  alt?: string;
}

/**
 * What the engine knows about a size:
 * - exact             — an offer with this price
 * - stock_unconfirmed — priced, but this very size isn't confirmed in stock
 * - price_unknown     — may be on sale, the price couldn't be fetched
 * - no_offers         — nobody sells it
 */
export type SkuPriceStatus = 'exact' | 'stock_unconfirmed' | 'price_unknown' | 'no_offers';

/** Lowest / highest price among the sizes, ¥ — a hint, never used to price an order. */
export interface PriceRangeYuan {
  min: number;
  max: number;
}

export interface DewuProductSku {
  dwSkuId: string;
  size: string;
  version?: string;
  minBidPrice: number;
  /** Has a price (can be calculated as is). The label comes from priceStatus. */
  isAvailable: boolean;
  priceYuan: number | null;
  /** Missing only in data saved before 2026-12-09 — read it with skuPriceStatus(). */
  priceStatus?: SkuPriceStatus;
  /** Photo of this colourway (the product photo when the engine has none). */
  image?: string;
}

export interface DewuResolvedProduct {
  originalLink: string;
  resolvedUrl: string;
  dwSpuId: string;
  title: string;
  /** Original (Chinese) title from Poizon — the forwarder needs it. */
  titleCn?: string;
  brand?: string;
  mainImage?: string;
  gallery: ProductImage[];
  categoryL1?: string;
  categoryL2?: string;
  categoryL3?: string;
  sizeChart?: string;
  skus: DewuProductSku[];
  availableSkus: DewuProductSku[];
  priceRangeYuan?: PriceRangeYuan;
  /** What tells the options apart: a size (clothes, shoes) or anything else (memory, kit, volume). */
  variantKind?: 'size' | 'variant';
}

export interface ResolveProductRequest {
  link: string;
}

/**
 * Machine-readable reason carried in the `code` field of a failed product
 * resolve response, so the UI can explain what actually went wrong:
 * - LINK_UNRECOGNIZED     — link couldn't be parsed / expanded to a spuId (400)
 * - PRODUCT_NOT_AVAILABLE — Poizon's distribution portal refuses to return this item (422)
 * - PRODUCT_UNPARSEABLE   — item returned, but without usable sizes/prices (422)
 * - ENGINE_UNAVAILABLE    — price engine unreachable / session expired / upstream error (503)
 */
export type ProductResolveErrorCode =
  | 'LINK_UNRECOGNIZED'
  | 'PRODUCT_NOT_AVAILABLE'
  | 'PRODUCT_UNPARSEABLE'
  | 'ENGINE_UNAVAILABLE';
