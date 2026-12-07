import type { AdminPromoDto, PromoKind } from '@lean-poizon/shared';
import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Inject,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { Prisma, type PromoCode, type StaffAccount, StaffRole } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

import { PrismaService } from '../../prisma/prisma.service';
import { normalizePromoCode } from '../loyalty/loyalty.service';
import { CurrentStaff } from '../staff/decorators/current-staff.decorator';
import { JwtStaffAuthGuard } from '../staff/guards/jwt-staff-auth.guard';

const BOT_USERNAME = 'lh_poizonbot';
/** No 0/O, 1/I/L — easy to read from a post. */
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export class CreatePromoDto {
  @IsOptional()
  @IsString()
  @MaxLength(32)
  code?: string;

  @IsIn(['minus', 'set'])
  kind!: PromoKind;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(100)
  value!: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  maxActivations?: number | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  ordersPerActivation?: number;

  @IsOptional()
  @IsString()
  expiresAt?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  note?: string | null;
}

export class SetPromoActiveDto {
  @IsBoolean()
  active!: boolean;
}

export class SetUserCommissionDto {
  /** null → usual commission + loyalty. */
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(100)
  commissionPercent?: number | null;
}

/** Promo codes for channel giveaways + personal commission for friends. Owner/admins only. */
@Controller('admin')
@UseGuards(JwtStaffAuthGuard)
export class AdminPromoController {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  private assertAdmin(staff?: StaffAccount): void {
    if (!staff || staff.role !== StaffRole.ADMIN) {
      throw new ForbiddenException('Доступно только администратору.');
    }
  }

  @Get('promos')
  async list(@CurrentStaff() staff: StaffAccount): Promise<AdminPromoDto[]> {
    this.assertAdmin(staff);
    const rows = await this.prisma.promoCode.findMany({
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    return rows.map(toDto);
  }

  @Post('promos')
  async create(
    @CurrentStaff() staff: StaffAccount,
    @Body() dto: CreatePromoDto,
  ): Promise<AdminPromoDto> {
    this.assertAdmin(staff);
    const value = Number(dto.value);
    if (dto.kind === 'minus' && value <= 0)
      throw new BadRequestException('Скидка должна быть больше 0.');
    let expiresAt: Date | null = null;
    if (dto.expiresAt) {
      // «2026-12-31» → end of that day, Moscow time.
      const day = /^\d{4}-\d{2}-\d{2}$/.test(dto.expiresAt)
        ? new Date(`${dto.expiresAt}T23:59:59+03:00`)
        : new Date(dto.expiresAt);
      if (Number.isNaN(day.getTime())) throw new BadRequestException('Неверная дата.');
      expiresAt = day;
    }
    const wanted = dto.code ? normalizePromoCode(dto.code) : '';
    if (dto.code && wanted.length < 3)
      throw new BadRequestException('Код — минимум 3 латинские буквы или цифры.');

    for (let attempt = 0; attempt < 5; attempt++) {
      const code = wanted || randomCode();
      try {
        const row = await this.prisma.promoCode.create({
          data: {
            code,
            kind: dto.kind,
            value: new Prisma.Decimal(value),
            maxActivations: dto.maxActivations ? Number(dto.maxActivations) : null,
            ordersPerActivation: dto.ordersPerActivation ? Number(dto.ordersPerActivation) : 1,
            expiresAt,
            note: dto.note?.trim() || null,
          },
        });
        return toDto(row);
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
          if (wanted) throw new BadRequestException('Такой код уже есть.');
          continue;
        }
        throw error;
      }
    }
    throw new BadRequestException('Не получилось придумать код — попробуйте ещё раз.');
  }

  @Patch('promos/:id')
  async setActive(
    @CurrentStaff() staff: StaffAccount,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SetPromoActiveDto,
  ): Promise<AdminPromoDto> {
    this.assertAdmin(staff);
    const row = await this.prisma.promoCode
      .update({ where: { id }, data: { active: dto.active } })
      .catch(() => {
        throw new NotFoundException('Промокод не найден.');
      });
    return toDto(row);
  }

  @Patch('users/:id/commission')
  async setUserCommission(
    @CurrentStaff() staff: StaffAccount,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SetUserCommissionDto,
  ): Promise<{ commissionPercent: number | null }> {
    this.assertAdmin(staff);
    const value =
      dto.commissionPercent === undefined || dto.commissionPercent === null
        ? null
        : Number(dto.commissionPercent);
    const row = await this.prisma.user
      .update({
        where: { id },
        data: { commissionPercent: value === null ? null : new Prisma.Decimal(value) },
        select: { commissionPercent: true },
      })
      .catch(() => {
        throw new NotFoundException('Клиент не найден.');
      });
    return {
      commissionPercent: row.commissionPercent != null ? Number(row.commissionPercent) : null,
    };
  }
}

function randomCode(): string {
  let out = 'LH';
  for (let i = 0; i < 6; i++)
    out += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  return out;
}

function toDto(row: PromoCode): AdminPromoDto {
  return {
    id: row.id,
    code: row.code,
    kind: row.kind as PromoKind,
    value: Number(row.value),
    maxActivations: row.maxActivations,
    activations: row.activations,
    ordersPerActivation: row.ordersPerActivation,
    expiresAt: row.expiresAt?.toISOString() ?? null,
    note: row.note,
    active: row.active,
    createdAt: row.createdAt.toISOString(),
    link: `https://t.me/${BOT_USERNAME}?startapp=promo_${row.code}`,
  };
}
