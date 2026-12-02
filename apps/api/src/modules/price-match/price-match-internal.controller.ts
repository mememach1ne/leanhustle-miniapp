import { Body, Controller, HttpCode, Inject, Post, UseGuards } from '@nestjs/common';
import { IsOptional, IsString, MaxLength } from 'class-validator';

import { InternalBotTokenGuard } from '../auth/guards/internal-bot-token.guard';
import { ChatLinksDto } from '../chat-calc/chat-calc-internal.controller';
import { PriceMatchService } from './price-match.service';

export class PriceMatchDto extends ChatLinksDto {
  /** A photo sent to the bot (Telegram file_id of the largest size); `text` is its caption. */
  @IsOptional()
  @IsString()
  @MaxLength(256)
  photoFileId?: string;
}

/** Bot only: a Russian marketplace link, a photo or «найди …» (handled for the owner only). */
@Controller()
@UseGuards(InternalBotTokenGuard)
export class PriceMatchInternalController {
  constructor(@Inject(PriceMatchService) private readonly priceMatch: PriceMatchService) {}

  @Post('price-match-internal/links')
  @HttpCode(200)
  links(@Body() dto: PriceMatchDto): Promise<{ handled: boolean }> {
    return this.priceMatch.intake(dto);
  }
}
