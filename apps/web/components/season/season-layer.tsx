'use client';

import { useEffect } from 'react';

import { useSeason } from '../../lib/season';
import { Snowfall } from './snowfall';

/** Marks <html data-season> for the theme CSS and runs the theme's animation layer. */
export function SeasonLayer() {
  const season = useSeason();

  useEffect(() => {
    const html = document.documentElement;
    if (season) html.dataset.season = season;
    else delete html.dataset.season;
  }, [season]);

  return season === 'newyear' ? <Snowfall /> : null;
}
