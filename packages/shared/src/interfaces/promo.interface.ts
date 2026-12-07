/** minus: commission − value percentage points; set: commission becomes value %. */
export type PromoKind = 'minus' | 'set';

/** A promo the client has activated and can still use. */
export interface MyPromoDto {
  code: string;
  kind: PromoKind;
  value: number;
  /** How many more orders it applies to. */
  ordersLeft: number;
  expiresAt: string | null;
}

/** What the client pays as commission right now and why (profile → «Лояльность»). */
export interface MyCommissionDto {
  /** Usual commission %. */
  basePercent: number;
  /** Commission the next order gets. */
  effectivePercent: number;
  /** Personal commission set by the owner, or null. */
  personalPercent: number | null;
  /** Promo that applies to the next order, or null. */
  applied: MyPromoDto | null;
  /** All activated promos with orders left. */
  promos: MyPromoDto[];
}

export interface PromoActivateResponse {
  ok: boolean;
  message: string;
  promo?: MyPromoDto;
}

export interface AdminPromoDto {
  id: string;
  code: string;
  kind: PromoKind;
  value: number;
  maxActivations: number | null;
  activations: number;
  ordersPerActivation: number;
  expiresAt: string | null;
  note: string | null;
  active: boolean;
  createdAt: string;
  /** t.me link that opens the Mini App and activates the code. */
  link: string;
}

export interface CreatePromoRequest {
  /** Empty → random (LH + 6 characters). */
  code?: string;
  kind: PromoKind;
  value: number;
  /** null/0 → unlimited. */
  maxActivations?: number | null;
  ordersPerActivation?: number;
  /** ISO date; end of that day Moscow time. */
  expiresAt?: string | null;
  note?: string | null;
}

/** Short human text: «−3% к комиссии» / «комиссия 0%». */
export function promoTitle(promo: { kind: PromoKind; value: number }): string {
  const v = String(Number(promo.value)).replace('.', ',');
  return promo.kind === 'set' ? `комиссия ${v}%` : `−${v}% к комиссии`;
}
