'use client';

import type { SeasonId, SeasonStateDto } from '@lean-poizon/shared';
import { resolveSeason } from '@lean-poizon/shared';
import { useEffect, useState } from 'react';
import { create } from 'zustand';

import { apiClient } from './api-client';

const PREVIEW_KEY = 'lh:season-preview';

interface SeasonStore {
  season: SeasonId | null;
  loaded: boolean;
  load: () => void;
}

/** `?season=newyear` / `?season=off` — preview a theme before its dates (kept for the session). */
function preview(): SeasonId | 'off' | null {
  try {
    const fromUrl = new URLSearchParams(window.location.search).get('season');
    if (fromUrl === 'off' || fromUrl === 'newyear') sessionStorage.setItem(PREVIEW_KEY, fromUrl);
    if (fromUrl === 'auto') sessionStorage.removeItem(PREVIEW_KEY);
    const stored = sessionStorage.getItem(PREVIEW_KEY);
    return stored === 'off' || stored === 'newyear' ? stored : null;
  } catch {
    return null;
  }
}

let started = false;

export const useSeasonStore = create<SeasonStore>((set) => ({
  // null on the server and the first client render (no hydration mismatch).
  season: null,
  loaded: false,
  load: () => {
    if (started) return;
    started = true;
    const forced = preview();
    if (forced) {
      set({ season: forced === 'off' ? null : forced, loaded: true });
      return;
    }
    // Calendar guess right away; the server (owner's switch) confirms a moment later.
    set({ season: resolveSeason('auto') });
    apiClient
      .get<SeasonStateDto>('/season')
      .then((res) => set({ season: res.data.season, loaded: true }))
      .catch(() => set({ loaded: true }));
  },
}));

/** The active seasonal theme (null = usual design). Also marks <html data-season>. */
export function useSeason(): SeasonId | null {
  const season = useSeasonStore((s) => s.season);
  const load = useSeasonStore((s) => s.load);
  useEffect(() => {
    load();
  }, [load]);
  return season;
}

/** Reduced motion asked by the system — decorations stay, animations stop. */
export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReduced(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);
  return reduced;
}

/** Snow burst over the screen (after an order is placed). */
export function celebrate(): void {
  window.dispatchEvent(new Event('lh:celebrate'));
}
