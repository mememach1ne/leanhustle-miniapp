/**
 * Public Poizon (Dewu) page of a product. Phone: the product with «open in the
 * app»; desktop: a QR code of the product for the app. (www.poizon.com is the
 * international shop — its /product/detail redirects to the home page.)
 */
export const poizonProductUrl = (spuId: string): string =>
  `https://fast.dewu.com/page/productDetail?spuId=${encodeURIComponent(spuId)}`;
