import type {
  LoyaltyStatusDto,
  LoyaltyTier,
  MyCommissionDto,
  MyPromoDto,
  PromoActivateResponse,
  PromoKind,
} from '@lean-poizon/shared';
import { DEFAULT_LOYALTY_TIERS } from '@lean-poizon/shared';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { type BusinessSettings, OrderStatus, Prisma, type User } from '@prisma/client';

import { PrismaService } from '../../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';

/**
 * Orders that count towards a user's lifetime loyalty spend: everything that
 * has actually been paid for. Unpaid drafts (CREATED / PAYMENT_PENDING) and
 * cancelled orders are excluded so the tier can't be inflated for free.
 */
const LOYALTY_QUALIFYING_STATUSES: OrderStatus[] = [
  OrderStatus.PAID_AWAITING_PURCHASE,
  OrderStatus.PURCHASED,
  OrderStatus.DELIVERY_PAYMENT_PENDING,
  OrderStatus.DELIVERY_PAID,
  OrderStatus.DUTY_PAYMENT_PENDING,
  OrderStatus.DUTY_PAID,
  OrderStatus.TRACK_CODE_RECEIVED,
  OrderStatus.DELIVERED,
];

interface ResolvedLadder {
  currentTier: LoyaltyTier | null;
  nextTier: LoyaltyTier | null;
  amountToNextUsd: number | null;
  discountPercentPoints: number;
}

type PrismaClientLike = PrismaService | Prisma.TransactionClient;

@Injectable()
export class LoyaltyService {
  private readonly logger = new Logger(LoyaltyService.name);
  private readonly prisma: PrismaService;
  private readonly settingsService: SettingsService;

  constructor(
    @Inject(PrismaService) prisma: PrismaService,
    @Inject(SettingsService) settingsService: SettingsService,
  ) {
    this.prisma = prisma;
    this.settingsService = settingsService;
  }

  /** Cumulative goods spend (USD) over the user's paid, non-cancelled orders. */
  async getSpentUsd(userId: string, client: PrismaClientLike = this.prisma): Promise<number> {
    const aggregate = await client.order.aggregate({
      where: {
        userId,
        status: { in: LOYALTY_QUALIFYING_STATUSES },
      },
      _sum: { totalUsd: true },
    });

    return Number(aggregate._sum.totalUsd ?? 0);
  }

  /**
   * Commission discount (percentage points) for a user right now — what every
   * price (product card, cart, checkout, chat «Расчёт») subtracts from the
   * commission. Personal commission wins outright; otherwise loyalty plus the
   * best activated promo (`promo: false` — staff manual orders — skips promos).
   */
  async getDiscountPercentPoints(
    user: Pick<User, 'id'>,
    settings?: BusinessSettings,
    client: PrismaClientLike = this.prisma,
    opts: { promo?: boolean } = {},
  ): Promise<number> {
    return (await this.commissionFor(user, settings, client, opts)).points;
  }

  /** The discount plus where it came from (checkout needs the promo to use it up). */
  async commissionFor(
    user: Pick<User, 'id'>,
    settings?: BusinessSettings,
    client: PrismaClientLike = this.prisma,
    opts: { promo?: boolean } = {},
  ): Promise<{
    points: number;
    basePercent: number;
    personalPercent: number | null;
    activationId: string | null;
    applied: MyPromoDto | null;
    promos: MyPromoDto[];
  }> {
    const resolvedSettings = settings ?? (await this.settingsService.getCurrentSettings());
    const base = Number(resolvedSettings.commissionPercent);
    const row = await client.user.findUnique({
      where: { id: user.id },
      select: { commissionPercent: true },
    });
    const personal = row?.commissionPercent != null ? Number(row.commissionPercent) : null;
    if (personal !== null) {
      return {
        points: Math.max(0, base - personal),
        basePercent: base,
        personalPercent: personal,
        activationId: null,
        applied: null,
        promos: [],
      };
    }

    let loyaltyPoints = 0;
    if (resolvedSettings.loyaltyEnabled) {
      const spentUsd = await this.getSpentUsd(user.id, client);
      loyaltyPoints = this.resolveLadder(
        spentUsd,
        this.readTiers(resolvedSettings),
      ).discountPercentPoints;
    }

    const promos = opts.promo === false ? [] : await this.usablePromos(user.id, client);
    let points = loyaltyPoints;
    let best: (typeof promos)[number] | null = null;
    for (const p of promos) {
      const withPromo =
        p.kind === 'set' ? Math.max(loyaltyPoints, base - p.value) : loyaltyPoints + p.value;
      if (withPromo > points) {
        points = withPromo;
        best = p;
      }
    }
    return {
      points: Math.min(base, Math.max(0, points)),
      basePercent: base,
      personalPercent: null,
      activationId: best?.activationId ?? null,
      applied: best ? toMyPromo(best) : null,
      promos: promos.map(toMyPromo),
    };
  }

  /** Activated, unused, unexpired promos of a user. */
  private async usablePromos(
    userId: string,
    client: PrismaClientLike,
  ): Promise<Array<MyPromoDto & { activationId: string }>> {
    const now = new Date();
    const rows = await client.promoActivation.findMany({
      where: {
        userId,
        ordersLeft: { gt: 0 },
        promo: { active: true, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
      },
      include: { promo: true },
      orderBy: { activatedAt: 'asc' },
    });
    return rows.map((r) => ({
      activationId: r.id,
      code: r.promo.code,
      kind: r.promo.kind as PromoKind,
      value: Number(r.promo.value),
      ordersLeft: r.ordersLeft,
      expiresAt: r.promo.expiresAt?.toISOString() ?? null,
    }));
  }

  /** Commission summary for the client's «Лояльность» page. */
  async getMyCommission(user: Pick<User, 'id'>): Promise<MyCommissionDto> {
    const c = await this.commissionFor(user);
    return {
      basePercent: c.basePercent,
      effectivePercent: Math.max(0, Math.round((c.basePercent - c.points) * 100) / 100),
      personalPercent: c.personalPercent,
      applied: c.applied,
      promos: c.promos,
    };
  }

  /** The order used this promo: one order less on the activation, remembered on the order. */
  async usePromo(activationId: string, orderId: string, client: PrismaClientLike): Promise<void> {
    const { count } = await client.promoActivation.updateMany({
      where: { id: activationId, ordersLeft: { gt: 0 } },
      data: { ordersLeft: { decrement: 1 } },
    });
    if (count) {
      await client.order.update({
        where: { id: orderId },
        data: { promoActivationId: activationId },
      });
    }
  }

  /** Cancelled order gives its promo back. */
  async releasePromo(orderId: string, client: PrismaClientLike): Promise<void> {
    const order = await client.order.findUnique({
      where: { id: orderId },
      select: { promoActivationId: true },
    });
    if (!order?.promoActivationId) return;
    await client.promoActivation.updateMany({
      where: { id: order.promoActivationId },
      data: { ordersLeft: { increment: 1 } },
    });
    await client.order.update({ where: { id: orderId }, data: { promoActivationId: null } });
  }

  /** Client enters a code (or opens a promo link). */
  async activatePromo(user: Pick<User, 'id'>, raw: string): Promise<PromoActivateResponse> {
    const code = normalizePromoCode(raw);
    if (!code) return { ok: false, message: 'Введите промокод.' };
    const promo = await this.prisma.promoCode.findUnique({ where: { code } });
    if (!promo || !promo.active) return { ok: false, message: 'Такого промокода нет.' };
    if (promo.expiresAt && promo.expiresAt <= new Date())
      return { ok: false, message: 'Срок действия промокода закончился.' };

    const mine = await this.prisma.promoActivation.findUnique({
      where: { promoId_userId: { promoId: promo.id, userId: user.id } },
    });
    const dto = (ordersLeft: number): MyPromoDto => ({
      code: promo.code,
      kind: promo.kind as PromoKind,
      value: Number(promo.value),
      ordersLeft,
      expiresAt: promo.expiresAt?.toISOString() ?? null,
    });
    if (mine) {
      return mine.ordersLeft > 0
        ? {
            ok: true,
            message: 'Промокод уже у вас — применится к следующему заказу.',
            promo: dto(mine.ordersLeft),
          }
        : { ok: false, message: 'Вы уже использовали этот промокод.' };
    }

    try {
      await this.prisma.$transaction(async (tx) => {
        const { count } = await tx.promoCode.updateMany({
          where: {
            id: promo.id,
            ...(promo.maxActivations ? { activations: { lt: promo.maxActivations } } : {}),
          },
          data: { activations: { increment: 1 } },
        });
        if (!count) throw new PromoTakenError();
        await tx.promoActivation.create({
          data: { promoId: promo.id, userId: user.id, ordersLeft: promo.ordersPerActivation },
        });
      });
    } catch (error) {
      if (error instanceof PromoTakenError)
        return { ok: false, message: 'Этот промокод уже активировали — успейте в следующий раз.' };
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')
        return { ok: true, message: 'Промокод уже у вас.', promo: dto(promo.ordersPerActivation) };
      throw error;
    }
    this.logger.log(`Promo ${promo.code} activated by ${user.id}`);
    return {
      ok: true,
      message: 'Промокод активирован — скидка применится к следующему заказу.',
      promo: dto(promo.ordersPerActivation),
    };
  }

  /** Full loyalty status for the profile teaser. */
  async getStatus(user: Pick<User, 'id'>): Promise<LoyaltyStatusDto> {
    const settings = await this.settingsService.getCurrentSettings();
    const tiers = this.readTiers(settings);
    const enabled = settings.loyaltyEnabled;

    if (!enabled) {
      return {
        enabled,
        eligible: false,
        spentUsd: 0,
        discountPercentPoints: 0,
        currentTier: null,
        nextTier: tiers[0] ?? null,
        amountToNextUsd: tiers[0]?.thresholdUsd ?? null,
        tiers,
      };
    }

    const spentUsd = await this.getSpentUsd(user.id);
    const ladder = this.resolveLadder(spentUsd, tiers);

    return {
      enabled,
      eligible: true,
      spentUsd,
      discountPercentPoints: ladder.discountPercentPoints,
      currentTier: ladder.currentTier,
      nextTier: ladder.nextTier,
      amountToNextUsd: ladder.amountToNextUsd,
      tiers,
    };
  }

  /** Resolve which tier a given spend falls into (tiers must be threshold-sorted). */
  private resolveLadder(spentUsd: number, tiers: LoyaltyTier[]): ResolvedLadder {
    const sorted = [...tiers].sort((a, b) => a.thresholdUsd - b.thresholdUsd);

    let currentTier: LoyaltyTier | null = null;
    let nextTier: LoyaltyTier | null = null;

    for (const tier of sorted) {
      if (spentUsd >= tier.thresholdUsd) {
        currentTier = tier;
      } else {
        nextTier = tier;
        break;
      }
    }

    const amountToNextUsd = nextTier
      ? Math.max(0, Math.round((nextTier.thresholdUsd - spentUsd) * 100) / 100)
      : null;

    return {
      currentTier,
      nextTier,
      amountToNextUsd,
      discountPercentPoints: currentTier?.discountPercentPoints ?? 0,
    };
  }

  /** Read + normalize the tier ladder stored on business settings. */
  private readTiers(settings: BusinessSettings): LoyaltyTier[] {
    const value = settings.loyaltyTiers;

    if (!Array.isArray(value)) {
      return DEFAULT_LOYALTY_TIERS;
    }

    const tiers: LoyaltyTier[] = [];

    for (const entry of value) {
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
        continue;
      }

      const record = entry as Record<string, unknown>;
      const key = typeof record.key === 'string' ? record.key : '';
      const name = typeof record.name === 'string' ? record.name : '';
      const thresholdUsd = Number(record.thresholdUsd);
      const discountPercentPoints = Number(record.discountPercentPoints);

      if (
        !key ||
        !name ||
        !Number.isFinite(thresholdUsd) ||
        !Number.isFinite(discountPercentPoints)
      ) {
        continue;
      }

      tiers.push({ key, name, thresholdUsd, discountPercentPoints });
    }

    if (tiers.length === 0) {
      return DEFAULT_LOYALTY_TIERS;
    }

    return tiers.sort((a, b) => a.thresholdUsd - b.thresholdUsd);
  }
}

class PromoTakenError extends Error {}

/** Russian letters that look like Latin ones (typed on a Russian keyboard). */
const LOOKALIKE: Record<string, string> = {
  А: 'A',
  В: 'B',
  Е: 'E',
  К: 'K',
  М: 'M',
  Н: 'H',
  О: 'O',
  Р: 'P',
  С: 'C',
  Т: 'T',
  Х: 'X',
  У: 'Y',
};

/** «lh ny25», «promo_LHNY25», «LН…» with a Russian Н → «LHNY25». */
export function normalizePromoCode(raw: string): string {
  return raw
    .trim()
    .replace(/^promo_/i, '')
    .toUpperCase()
    .replace(/[А-ЯЁ]/g, (c) => LOOKALIKE[c] ?? c)
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 32);
}

function toMyPromo(p: MyPromoDto): MyPromoDto {
  return {
    code: p.code,
    kind: p.kind,
    value: p.value,
    ordersLeft: p.ordersLeft,
    expiresAt: p.expiresAt,
  };
}
