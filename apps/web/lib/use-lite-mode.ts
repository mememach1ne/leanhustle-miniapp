'use client';

import { useCallback, useEffect, useSyncExternalStore } from 'react';

const STORAGE_KEY = 'lh_lite';

/**
 * "Lite" mode from leanhustle.net: drops the WebGL liquid background,
 * blur and fewer animations. Since 2026-12-13 it turns on by itself only on
 * really weak devices (≤ 2 GB memory, ≤ 2 cores) or with «save data»; phones
 * and touch screens keep the full design and switch it in the profile. The
 * user's explicit choice is remembered. One state for the whole app
 * (desktop switch, profile switch), shown as `html.lite` for CSS.
 */
let lite: boolean | null = null;
const listeners = new Set<() => void>();

function detect(): boolean {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored === '1' || stored === '0') return stored === '1';
  } catch {
    // Storage blocked — fall back to auto-detection.
  }
  const nav = navigator as Navigator & {
    deviceMemory?: number;
    connection?: { saveData?: boolean };
  };
  const weak = Boolean(nav.hardwareConcurrency && nav.hardwareConcurrency <= 2);
  const lowMem = Boolean(nav.deviceMemory && nav.deviceMemory <= 2);
  const saveData = Boolean(nav.connection?.saveData);
  return weak || lowMem || saveData;
}

function set(next: boolean) {
  lite = next;
  document.documentElement.classList.toggle('lite', next);
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useLiteMode() {
  const value = useSyncExternalStore(
    subscribe,
    () => lite,
    () => null,
  );

  useEffect(() => {
    if (lite === null) set(detect());
  }, []);

  const toggle = useCallback(() => {
    const next = !lite;
    try {
      localStorage.setItem(STORAGE_KEY, next ? '1' : '0');
    } catch {
      // Ignore — the choice just won't persist.
    }
    set(next);
  }, []);

  return { lite: value ?? false, ready: value !== null, toggle };
}
