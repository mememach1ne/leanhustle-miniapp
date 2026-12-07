import type { LoyaltyStatusDto, MyCommissionDto, PromoActivateResponse } from '@lean-poizon/shared';
import { Body, Controller, Get, HttpCode, Inject, Post, UseGuards } from '@nestjs/common';
import type { User } from '@prisma/client';
import { IsString, MaxLength } from 'class-validator';

import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { LoyaltyService } from './loyalty.service';

export class ActivatePromoDto {
  @IsString()
  @MaxLength(64)
  code!: string;
}

@Controller('loyalty')
@UseGuards(JwtAuthGuard)
export class LoyaltyController {
  private readonly loyaltyService: LoyaltyService;

  constructor(@Inject(LoyaltyService) loyaltyService: LoyaltyService) {
    this.loyaltyService = loyaltyService;
  }

  @Get('me')
  getMyStatus(@CurrentUser() user: User): Promise<LoyaltyStatusDto> {
    return this.loyaltyService.getStatus(user);
  }

  /** What the next order's commission is: personal, loyalty, promo. */
  @Get('commission')
  getMyCommission(@CurrentUser() user: User): Promise<MyCommissionDto> {
    return this.loyaltyService.getMyCommission(user);
  }

  /** Promo code typed in or opened by link (startapp=promo_<code>). */
  @Post('promo')
  @HttpCode(200)
  activatePromo(
    @CurrentUser() user: User,
    @Body() dto: ActivatePromoDto,
  ): Promise<PromoActivateResponse> {
    return this.loyaltyService.activatePromo(user, dto.code);
  }
}
