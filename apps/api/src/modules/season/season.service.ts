import type { SeasonMode, SeasonStateDto } from '@lean-poizon/shared';
import { resolveSeason, SEASONS } from '@lean-poizon/shared';
import { Inject, Injectable } from '@nestjs/common';

import { PrismaService } from '../../prisma/prisma.service';

const KEY = 'season_mode';
const CACHE_MS = 60 * 1000;

/** Which seasonal theme the app shows now (calendar, or the owner's choice). */
@Injectable()
export class SeasonService {
  private cached: { at: number; mode: SeasonMode } | null = null;

  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async state(): Promise<SeasonStateDto> {
    const mode = await this.mode();
    return { season: resolveSeason(mode), mode };
  }

  async mode(): Promise<SeasonMode> {
    if (this.cached && Date.now() - this.cached.at < CACHE_MS) return this.cached.mode;
    const row = await this.prisma.appFlag.findUnique({ where: { key: KEY } });
    const mode = isMode(row?.value) ? row.value : 'auto';
    this.cached = { at: Date.now(), mode };
    return mode;
  }

  async setMode(mode: SeasonMode): Promise<SeasonStateDto> {
    await this.prisma.appFlag.upsert({
      where: { key: KEY },
      create: { key: KEY, value: mode },
      update: { value: mode },
    });
    this.cached = null;
    return this.state();
  }
}

export function isMode(value: unknown): value is SeasonMode {
  return value === 'auto' || value === 'off' || SEASONS.some((s) => s.id === value);
}
