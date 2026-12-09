/**
 * Public Poizon (Dewu) page of a product. Phone: the product with «open in the
 * app»; desktop: a QR code of the product for the app. (www.poizon.com is the
 * international shop — its /product/detail redirects to the home page.)
 */
export const poizonProductUrl = (spuId: string): string =>
  `https://fast.dewu.com/page/productDetail?spuId=${encodeURIComponent(spuId)}`;

const DEAD_LINK = /^https?:\/\/(?:www\.)?poizon\.com\/product\/detail\?(?:.*&)?spuId=(\d+)/i;

/**
 * A link that opens the product: www.poizon.com/product/detail (an app opened
 * before 2026-12-10 still sends it) → the Dewu page; any other link as is.
 */
export const workingProductLink = (link: string): string => {
  const spuId = DEAD_LINK.exec(link)?.[1];
  return spuId ? poizonProductUrl(spuId) : link;
};
