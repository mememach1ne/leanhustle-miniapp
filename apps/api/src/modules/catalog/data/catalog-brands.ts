/**
 * Brands people in Russia know and actually look for on Poizon — the white
 * list for the background catalog crawl and for brand detection in titles.
 * Niche models of these brands are kept regardless of sales (Sergey,
 * 2026-12-07: «уникальные товары реально востребованы»); unknown brands are
 * not crawled but still come in through live search / links.
 *
 * `tier` decides how deep the crawl goes: 1 = brand × every type,
 * 2 = brand × its main types, 3 = brand alone.
 * `ru` — how clients type it in Russian (search understands these).
 * `aliases` — other spellings found in Poizon titles.
 * Brands marked «из заказов» came from LH orders.
 */
export interface CatalogBrand {
  name: string;
  tier: 1 | 2 | 3;
  ru?: string[];
  aliases?: string[];
  /** Types to crawl for tier 2 (defaults to the brand's group). */
  types?: string[];
}

export const CATALOG_BRANDS: CatalogBrand[] = [
  // ── Sneakers & sport ─────────────────────────────────────────────
  {
    name: 'Nike',
    tier: 1,
    ru: ['найк', 'найки', 'найке', 'nike'],
    aliases: ['NikeCourt', 'NikeLab', 'Nike ACG'],
  },
  {
    name: 'Jordan',
    tier: 1,
    ru: ['джордан', 'джорданы', 'джорданс'],
    aliases: ['Air Jordan', 'AJ1', 'AJ4'],
  },
  {
    name: 'Adidas',
    tier: 1,
    ru: ['адидас', 'адик', 'адики'],
    aliases: ['adidas originals', 'adidas neo'],
  },
  { name: 'New Balance', tier: 1, ru: ['нью баланс', 'нью беланс', 'нб'], aliases: ['NB'] },
  { name: 'Puma', tier: 2, ru: ['пума'] },
  { name: 'ASICS', tier: 2, ru: ['асикс', 'асикс'], aliases: ['Onitsuka Tiger'] },
  { name: 'Onitsuka Tiger', tier: 2, ru: ['оницука', 'оницука тайгер'] },
  { name: 'Salomon', tier: 2, ru: ['саломон', 'соломон'] },
  { name: 'Vans', tier: 2, ru: ['ванс'] },
  { name: 'Converse', tier: 2, ru: ['конверс', 'конверсы'], aliases: ['Jack Purcell'] },
  { name: 'Reebok', tier: 2, ru: ['рибок'] },
  { name: 'Saucony', tier: 3, ru: ['саукони'] },
  { name: 'Hoka', tier: 2, ru: ['хока'], aliases: ['HOKA ONE ONE'] },
  { name: 'On', tier: 3, ru: ['он раннинг'], aliases: ['On Running'] },
  { name: 'Mizuno', tier: 3, ru: ['мизуно'] },
  { name: 'Under Armour', tier: 2, ru: ['андер армор'] },
  { name: 'Fila', tier: 3, ru: ['фила'] },
  { name: 'Yeezy', tier: 2, ru: ['изи', 'йизи'] },
  {
    name: 'Li-Ning',
    tier: 2,
    ru: ['ли нинг', 'лининг'],
    aliases: ['LINING', 'Li Ning', 'Way of Wade'],
  },
  { name: 'Anta', tier: 2, ru: ['анта'] },
  { name: 'Xtep', tier: 3, ru: ['экстеп'] },
  { name: '361°', tier: 3, aliases: ['361 Degrees', '361'] },
  { name: 'Crocs', tier: 2, ru: ['крокс', 'кроксы'] },
  { name: 'UGG', tier: 2, ru: ['угги', 'угг'] },
  {
    name: 'Dr. Martens',
    tier: 2,
    ru: ['мартинсы', 'доктор мартинс'],
    aliases: ['Dr.Martens', 'Doc Martens'],
  },
  { name: 'Timberland', tier: 2, ru: ['тимберленд', 'тимбы'] },
  { name: 'Birkenstock', tier: 3, ru: ['биркеншток', 'биркены'] },
  { name: 'Clarks', tier: 3, ru: ['кларкс'] },
  { name: 'Skechers', tier: 3, ru: ['скечерс'] },
  { name: 'Merrell', tier: 3, ru: ['меррелл'] },
  { name: 'KUUJOO', tier: 3 }, // из заказов
  // ── Streetwear ───────────────────────────────────────────────────
  { name: 'Stussy', tier: 2, ru: ['стусси', 'стуси'], aliases: ['Stüssy'] },
  { name: 'Supreme', tier: 2, ru: ['суприм'] },
  { name: 'Carhartt', tier: 2, ru: ['кархарт'], aliases: ['Carhartt WIP'] },
  { name: 'Stone Island', tier: 2, ru: ['стон айленд', 'стоник', 'стоун айленд'] },
  { name: 'C.P. Company', tier: 3, ru: ['сп компани'], aliases: ['CP Company'] },
  { name: 'Palace', tier: 3, ru: ['палас'] },
  { name: 'Bape', tier: 3, ru: ['бейп'], aliases: ['A Bathing Ape'] },
  { name: 'Off-White', tier: 3, ru: ['офф вайт'], aliases: ['OFF WHITE'] },
  { name: 'Fear of God', tier: 3, ru: ['фир оф год'], aliases: ['Essentials', 'FOG'] },
  { name: 'Champion', tier: 2, ru: ['чемпион'] },
  { name: 'Dickies', tier: 2, ru: ['дикис', 'дикиз'] }, // из заказов
  { name: 'Kith', tier: 3, ru: ['кит'] },
  { name: 'Represent', tier: 3, ru: ['репрезент'] },
  { name: 'Corteiz', tier: 3, ru: ['кортейз'] },
  { name: 'Trapstar', tier: 3, ru: ['трапстар'] },
  { name: 'Chrome Hearts', tier: 3, ru: ['хром хартс'] },
  { name: 'Rick Owens', tier: 3, ru: ['рик оуэнс'] },
  { name: 'Ader Error', tier: 3 },
  { name: 'MLB', tier: 2, ru: ['млб'] },
  { name: 'Jeep', tier: 3, ru: ['джип'] }, // из заказов
  { name: 'FPA', tier: 3, ru: ['фпа'] }, // из заказов
  { name: 'XINYINSU', tier: 3 }, // из заказов
  { name: 'PSO Brand', tier: 3 }, // из заказов
  { name: 'ICH MODE', tier: 3 }, // из заказов
  { name: 'FAIRWHALE', tier: 3 }, // из заказов
  { name: 'PINCAI', tier: 3 }, // из заказов
  { name: 'NBJH', tier: 3 }, // из заказов
  { name: 'MUSCLETECH', tier: 3 }, // из заказов
  // ── Casual / premium ─────────────────────────────────────────────
  {
    name: 'Ralph Lauren',
    tier: 2,
    ru: ['ральф лорен', 'поло ральф'],
    aliases: ['Polo Ralph Lauren'],
  },
  { name: 'Lacoste', tier: 2, ru: ['лакост'] },
  { name: 'Tommy Hilfiger', tier: 2, ru: ['томми хилфигер', 'томи'] }, // из заказов
  { name: 'Calvin Klein', tier: 2, ru: ['кельвин кляйн', 'келвин кляйн'], aliases: ['CK'] },
  { name: "Levi's", tier: 2, ru: ['левис', 'ливайс'], aliases: ['Levis'] },
  { name: 'U.S. Polo Assn.', tier: 3, ru: ['юс поло'], aliases: ['US Polo'] }, // из заказов
  { name: 'Hugo Boss', tier: 3, ru: ['хуго босс', 'босс'], aliases: ['BOSS'] },
  { name: 'Diesel', tier: 3, ru: ['дизель'] },
  { name: 'Guess', tier: 3, ru: ['гесс'] },
  { name: 'Uniqlo', tier: 2, ru: ['юникло'] }, // из заказов
  { name: 'Zara', tier: 3, ru: ['зара'] },
  { name: 'Fred Perry', tier: 3, ru: ['фред перри'] },
  { name: 'Lululemon', tier: 3, ru: ['лулулемон'] },
  { name: "Victoria's Secret", tier: 3, ru: ['виктория сикрет'] }, // из заказов
  // ── Outdoor ──────────────────────────────────────────────────────
  {
    name: 'The North Face',
    tier: 1,
    ru: ['норт фейс', 'норс фейс', 'тнф', 'зе норт фейс'],
    aliases: ['TNF', 'North Face'],
  },
  {
    name: "Arc'teryx",
    tier: 2,
    ru: ['арктерикс', 'артерикс', 'арк'],
    aliases: ['Arcteryx', 'ARCTERYX'],
  },
  { name: 'Columbia', tier: 2, ru: ['коламбия', 'колумбия'] },
  { name: 'Patagonia', tier: 3, ru: ['патагония'] },
  { name: 'Canada Goose', tier: 3, ru: ['канада гус'] },
  { name: 'Moncler', tier: 2, ru: ['монклер'] },
  { name: 'Mammut', tier: 3, ru: ['маммут'] },
  { name: 'Kolon Sport', tier: 3, ru: ['колон'] },
  { name: 'Descente', tier: 3, ru: ['десант'] },
  { name: 'Bosideng', tier: 3, ru: ['босиденг'] },
  // ── Luxury ───────────────────────────────────────────────────────
  { name: 'Balenciaga', tier: 2, ru: ['баленсиага', 'баленсияга'] }, // из заказов
  { name: 'Gucci', tier: 2, ru: ['гуччи', 'гучи'] },
  { name: 'Prada', tier: 2, ru: ['прада'] },
  { name: 'Louis Vuitton', tier: 2, ru: ['луи виттон', 'лв'], aliases: ['LV'] },
  { name: 'Dior', tier: 2, ru: ['диор'] },
  { name: 'Chanel', tier: 3, ru: ['шанель'] },
  { name: 'Hermès', tier: 3, ru: ['гермес', 'эрмес'], aliases: ['Hermes'] },
  { name: 'Saint Laurent', tier: 3, ru: ['сен лоран', 'ив сен лоран'], aliases: ['YSL'] },
  { name: 'Burberry', tier: 3, ru: ['барберри'] },
  { name: 'Bottega Veneta', tier: 3, ru: ['боттега'] },
  { name: 'Loewe', tier: 3, ru: ['лоэве'] },
  { name: 'Celine', tier: 3, ru: ['селин'] },
  { name: 'Miu Miu', tier: 3, ru: ['миу миу'] },
  { name: 'Fendi', tier: 3, ru: ['фенди'] },
  { name: 'Versace', tier: 3, ru: ['версаче'] },
  { name: 'Givenchy', tier: 3, ru: ['живанши'] },
  { name: 'Valentino', tier: 3, ru: ['валентино'] },
  {
    name: 'Alexander McQueen',
    tier: 3,
    ru: ['маккуин', 'александр маккуин'],
    aliases: ['McQueen'],
  },
  { name: 'Maison Margiela', tier: 3, ru: ['маржела', 'марджела'], aliases: ['Margiela', 'MM6'] }, // из заказов
  { name: 'Coach', tier: 3, ru: ['коач', 'коуч'] },
  { name: 'Michael Kors', tier: 3, ru: ['майкл корс'], aliases: ['MK'] },
  { name: 'Tory Burch', tier: 3, ru: ['тори берч'] },
  { name: 'Golden Goose', tier: 3, ru: ['голден гус'] },
  { name: 'Amiri', tier: 3, ru: ['амири'] },
  { name: 'Ami Paris', tier: 3, ru: ['ами'], aliases: ['AMI'] },
  { name: 'Acne Studios', tier: 3, ru: ['акне'] },
  { name: 'Thom Browne', tier: 3, ru: ['том браун'] },
  { name: 'Vivienne Westwood', tier: 3, ru: ['вивьен вествуд'] },
  { name: 'Jacquemus', tier: 3, ru: ['жакмюс'] },
  // ── Accessories, watches, eyewear, beauty ────────────────────────
  { name: 'Casio', tier: 2, ru: ['касио'], aliases: ['G-SHOCK', 'G-Shock'] },
  { name: 'Seiko', tier: 3, ru: ['сейко'] },
  { name: 'Tissot', tier: 3, ru: ['тиссот'] },
  { name: 'Daniel Wellington', tier: 3, ru: ['дэниел веллингтон'] },
  { name: 'Ray-Ban', tier: 3, ru: ['рей бан', 'рэйбан'], aliases: ['RayBan'] },
  { name: 'Oakley', tier: 3, ru: ['окли'] }, // из заказов
  { name: 'Gentle Monster', tier: 3, ru: ['джентл монстр'] },
  { name: 'Pandora', tier: 3, ru: ['пандора'] },
  { name: 'Swarovski', tier: 3, ru: ['сваровски'] },
  { name: 'Herschel', tier: 3, ru: ['гершель', 'хершель'] },
  { name: 'Samsonite', tier: 3, ru: ['самсонайт'] },
  { name: 'Rimowa', tier: 3, ru: ['римова'] },
  { name: 'Jo Malone', tier: 3, ru: ['джо малон'] },
  { name: 'Le Labo', tier: 3, ru: ['ле лабо'] },
  { name: 'Byredo', tier: 3, ru: ['байредо'] },
  { name: 'Tom Ford', tier: 3, ru: ['том форд'] },
  { name: 'Estée Lauder', tier: 3, ru: ['эсте лаудер'], aliases: ['Estee Lauder'] },
  { name: 'Lancôme', tier: 3, ru: ['ланком'], aliases: ['Lancome'] },
  { name: "Kiehl's", tier: 3, ru: ['килс'], aliases: ['Kiehls'] },
  // ── Electronics & toys ───────────────────────────────────────────
  {
    name: 'Apple',
    tier: 2,
    ru: ['эпл', 'эппл', 'айфон', 'айпад', 'аирподс', 'эирподс'],
    aliases: ['iPhone', 'iPad', 'AirPods', 'MacBook'],
  },
  { name: 'Samsung', tier: 3, ru: ['самсунг'] },
  { name: 'Xiaomi', tier: 3, ru: ['сяоми', 'ксиоми'] },
  { name: 'Huawei', tier: 3, ru: ['хуавей'] },
  { name: 'Sony', tier: 3, ru: ['сони'], aliases: ['PlayStation'] },
  { name: 'Nintendo', tier: 3, ru: ['нинтендо'], aliases: ['Switch'] },
  { name: 'DJI', tier: 3, ru: ['дджи', 'диджиай'] },
  { name: 'Dyson', tier: 3, ru: ['дайсон'] },
  { name: 'Marshall', tier: 3, ru: ['маршал', 'маршалл'] },
  { name: 'Bose', tier: 3, ru: ['боуз', 'бозе'] },
  { name: 'JBL', tier: 3, ru: ['джибиэль'] },
  { name: 'Pop Mart', tier: 3, ru: ['поп март', 'лабубу'], aliases: ['POPMART', 'Labubu'] },
  { name: 'LEGO', tier: 3, ru: ['лего'] },
];

/** Crawl types per tier-1 brand (Poizon understands these English words). */
export const CRAWL_TYPES_ALL = [
  'sneakers',
  'running shoes',
  'boots',
  'slides',
  'down jacket',
  'jacket',
  'hoodie',
  'sweatshirt',
  't-shirt',
  'pants',
  'shorts',
  'cap',
  'bag',
  'backpack',
  'socks',
];

/** Tier-2 brands: a few types that matter most for most brands. */
export const CRAWL_TYPES_MAIN = ['sneakers', 'jacket', 'hoodie', 't-shirt', 'pants', 'bag'];

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9а-яё°]+/gi, ' ')
    .trim();

interface BrandPattern {
  brand: string;
  pattern: string;
}

/** «nike», «air jordan»… → brand; longest first so «air jordan» beats «air». */
const TITLE_PATTERNS: BrandPattern[] = CATALOG_BRANDS.flatMap((b) =>
  [b.name, ...(b.aliases ?? [])].map((a) => ({ brand: b.name, pattern: norm(a) })),
)
  .filter((p) => p.pattern.length >= 2)
  .sort((a, b) => b.pattern.length - a.pattern.length);

/**
 * Brand of a Poizon title: the earliest whole-word match of a known brand
 * or alias (Poizon titles usually start with the brand: «Nike Dunk Low…»,
 * «574 New Balance…»). Null for unknown brands.
 */
export function detectBrand(title: string): string | null {
  const text = ` ${norm(title)} `;
  let best: { brand: string; at: number; len: number } | null = null;
  for (const p of TITLE_PATTERNS) {
    // Very short aliases (NB, CK, LV, MK, On…) only count at the very start of the title.
    const at = text.indexOf(` ${p.pattern} `);
    if (at < 0) continue;
    if (p.pattern.length <= 3 && at > 0) continue;
    if (!best || at < best.at || (at === best.at && p.pattern.length > best.len)) {
      best = { brand: p.brand, at, len: p.pattern.length };
    }
  }
  return best?.brand ?? null;
}

/** Russian spellings → brand name, longest first («нью баланс» before «нб»). */
export const RU_BRAND_WORDS: Array<{ word: string; brand: string }> = CATALOG_BRANDS.flatMap((b) =>
  (b.ru ?? []).map((w) => ({ word: w.toLowerCase(), brand: b.name })),
).sort((a, b) => b.word.length - a.word.length);
