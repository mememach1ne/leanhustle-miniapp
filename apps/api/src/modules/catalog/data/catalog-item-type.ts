/**
 * What kind of thing a Poizon card is and who it is for — read from the
 * English title («Nike Dunk Low Retro Skate Shoes Men's White»). Used by the
 * «Для вас» feed: a client's taste is brands + kinds + audience + budget.
 */

export type ItemType =
  | 'sneakers'
  | 'boots'
  | 'slides'
  | 'down'
  | 'jacket'
  | 'hoodie'
  | 'top'
  | 'pants'
  | 'shorts'
  | 'bag'
  | 'cap'
  | 'accessory'
  | 'beauty';

export type Audience = 'men' | 'women' | 'kids' | 'unisex';

/** Type nouns. The one that ENDS last in the title wins («Shoulder Bag», «Running Shoes»). */
const TYPE_WORDS: Array<{ type: ItemType; re: RegExp }> = [
  {
    type: 'sneakers',
    re: /\b(shoes?|sneakers?|trainers?|loafers?|mules?|clogs?|heels|pumps|skate shoes|running shoes)\b/g,
  },
  { type: 'boots', re: /\b(boots?|booties)\b/g },
  { type: 'slides', re: /\b(slides?|slippers?|sandals?|flip[- ]flops?)\b/g },
  {
    type: 'down',
    re: /\b(down jackets?|down coats?|down vests?|puffer( jackets?)?|parkas?|cotton[- ]padded( jackets?| coats?)?)\b/g,
  },
  {
    type: 'jacket',
    re: /\b(jackets?|coats?|windbreakers?|vests?|gilets?|outerwear|cardigans?|trench)\b/g,
  },
  { type: 'hoodie', re: /\b(hoodies?|sweatshirts?|pullovers?|sweaters?|knitwear|fleece)\b/g },
  { type: 'top', re: /\b(t-?shirts?|tees?|polos?|shirts?|tops?|tank tops?|jerseys?)\b/g },
  {
    type: 'pants',
    re: /\b(pants|trousers|jeans|joggers|leggings|sweatpants|cargo pants|overalls)\b/g,
  },
  { type: 'shorts', re: /\b(shorts)\b/g },
  {
    type: 'bag',
    re: /\b(bags?|backpacks?|totes?|handbags?|crossbody|duffel|clutch(es)?|pouch(es)?)\b/g,
  },
  { type: 'cap', re: /\b(caps?|hats?|beanies?|visors?|bucket hats?|headwear)\b/g },
  {
    type: 'accessory',
    re: /\b(socks?|belts?|wallets?|card holders?|sunglasses|glasses|scarf|scarves|gloves?|necklaces?|bracelets?|rings?|earrings?|watch(es)?|keychains?|key rings?|cases?|umbrellas?)\b/g,
  },
  {
    type: 'beauty',
    re: /\b(lipsticks?|perfume|fragrance|eau de|cosmetics?|face cream|hand cream|serum|lotion|makeup|mascara|cleanser)\b/g,
  },
];

/** Shoe model names that often come without the word «shoes». */
const SNEAKER_MODELS =
  /\b(dunk|air force|air max|blazer|jordan [1-9]|aj ?[1-9]|yeezy|samba|gazelle|campus|superstar|stan smith|forum|spezial|old skool|sk8|chuck|550|574|327|530|990|993|1906|2002r?|1000|9060|gel|kayano|nimbus|clifton|bondi|speedcat|vomero|pegasus|zoom|air flight|triumph|wave|style \d+|chunky|astir|hoka|saucony|mizuno|onitsuka|xt-6)\b/;

export function detectItemType(title: string): ItemType | null {
  // «Low top» / «High-top» describe shoes, not tops.
  const text = title.toLowerCase().replace(/\b(low|mid|high)[- ]?tops?\b/g, ' ');
  let best: { type: ItemType; end: number; len: number } | null = null;
  for (const { type, re } of TYPE_WORDS) {
    re.lastIndex = 0;
    for (const m of text.matchAll(re)) {
      const end = (m.index ?? 0) + m[0].length;
      if (!best || end > best.end || (end === best.end && m[0].length > best.len)) {
        best = { type, end, len: m[0].length };
      }
    }
  }
  if (best) return best.type;
  return SNEAKER_MODELS.test(text) ? 'sneakers' : null;
}

export function detectAudience(title: string): Audience | null {
  const text = title.toLowerCase();
  if (
    /\b(kids?|children|child|toddlers?|infants?|baby|babies|grade school|preschool|youth|boys?|girls?|\(gs\)|\(ps\)|\(td\))\b/.test(
      text,
    ) ||
    /\bgs\b|\bps\b|\btd\b/.test(text)
  )
    return 'kids';
  if (/\bunisex\b/.test(text)) return 'unisex';
  if (/\bwomen'?s?\b|\bwmns\b|\bfemale\b|\blad(y|ies)\b/.test(text)) return 'women';
  if (/\bmen'?s?\b|\bmale\b/.test(text)) return 'men';
  return null;
}

/** The shop's category dropdown → item type. */
export const SHOP_TYPE_TO_ITEM: Record<string, ItemType> = {
  Sneakers: 'sneakers',
  Jacket: 'jacket',
  Hoodie: 'hoodie',
  'T-Shirt': 'top',
  Pants: 'pants',
  Shorts: 'shorts',
  Bag: 'bag',
  Backpack: 'bag',
  Cap: 'cap',
  Slides: 'slides',
  Accessories: 'accessory',
};
