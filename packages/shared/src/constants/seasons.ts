/**
 * Seasonal design themes. A theme switches on by itself between `from` and
 * `to` (Moscow date, MM-DD, may wrap over New Year); the owner can force a
 * theme or switch them off in the admin panel (`SeasonMode`).
 */
export type SeasonId = 'newyear';
export type SeasonMode = 'auto' | 'off' | SeasonId;

export const SEASONS: Array<{ id: SeasonId; title: string; from: string; to: string }> = [
  { id: 'newyear', title: 'Новый год', from: '12-15', to: '01-10' },
];

export interface SeasonStateDto {
  /** Theme to show now, null = none. */
  season: SeasonId | null;
  mode: SeasonMode;
}

/** Moscow «MM-DD» for a moment. */
export function moscowMonthDay(now: Date = new Date()): string {
  const msk = new Date(now.getTime() + 3 * 60 * 60 * 1000);
  return `${String(msk.getUTCMonth() + 1).padStart(2, '0')}-${String(msk.getUTCDate()).padStart(2, '0')}`;
}

export function resolveSeason(mode: SeasonMode, now: Date = new Date()): SeasonId | null {
  if (mode === 'off') return null;
  if (mode !== 'auto') return mode;
  const md = moscowMonthDay(now);
  for (const s of SEASONS) {
    const inside = s.from <= s.to ? md >= s.from && md <= s.to : md >= s.from || md <= s.to;
    if (inside) return s.id;
  }
  return null;
}

/** Days from buying on Poizon to the parcel leaving our warehouse in China (buying + China post + packing). */
export const DAYS_TO_CHINA_WAREHOUSE = 7;

/** Will a delivery option make it by 31 December? null outside December or without terms. */
export function newYearArrival(
  daysMin: number | null,
  daysMax: number | null,
  now: Date = new Date(),
): 'yes' | 'maybe' | 'no' | null {
  if (daysMin === null || daysMax === null) return null;
  const msk = new Date(now.getTime() + 3 * 60 * 60 * 1000);
  if (msk.getUTCMonth() !== 11) return null;
  const left = 31 - msk.getUTCDate();
  if (DAYS_TO_CHINA_WAREHOUSE + daysMax <= left) return 'yes';
  if (DAYS_TO_CHINA_WAREHOUSE + daysMin <= left) return 'maybe';
  return 'no';
}

/** Whole days until 1 January (Moscow). */
export function daysToNewYear(now: Date = new Date()): number {
  const msk = new Date(now.getTime() + 3 * 60 * 60 * 1000);
  const year = msk.getUTCMonth() === 0 ? msk.getUTCFullYear() : msk.getUTCFullYear() + 1;
  const ny = Date.UTC(year, 0, 1);
  const today = Date.UTC(msk.getUTCFullYear(), msk.getUTCMonth(), msk.getUTCDate());
  return Math.round((ny - today) / 86_400_000);
}
