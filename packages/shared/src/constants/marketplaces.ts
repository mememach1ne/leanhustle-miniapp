/** Chinese marketplace an order was bought on. Poizon goes through the app; the rest via the manager. */
export const ORDER_MARKETPLACES = ['poizon', 'taobao', '1688', '95', 'goofish', 'pinduoduo'] as const;

export type OrderMarketplace = (typeof ORDER_MARKETPLACES)[number];

export const ORDER_MARKETPLACE_TITLE: Record<OrderMarketplace, string> = {
  poizon: 'Poizon',
  taobao: 'Taobao',
  '1688': '1688',
  '95': '95',
  goofish: 'Goofish',
  pinduoduo: 'Pinduoduo',
};

export const isOrderMarketplace = (value: unknown): value is OrderMarketplace =>
  typeof value === 'string' && (ORDER_MARKETPLACES as readonly string[]).includes(value);

/** Unknown / missing values (old rows) are Poizon. */
export const toOrderMarketplace = (value: unknown): OrderMarketplace =>
  isOrderMarketplace(value) ? value : 'poizon';
