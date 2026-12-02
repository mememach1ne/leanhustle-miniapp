import { Body, Controller, HttpCode, Inject, Post, UseGuards } from '@nestjs/common';

import { InternalBotTokenGuard } from '../auth/guards/internal-bot-token.guard';
import { ChatLinksDto } from '../chat-calc/chat-calc-internal.controller';
import { PriceMatchService } from './price-match.service';

/** Bot only: a message with a Russian marketplace link (handled for the owner only). */
@Controller()
@UseGuards(InternalBotTokenGuard)
export class PriceMatchInternalController {
  constructor(@Inject(PriceMatchService) private readonly priceMatch: PriceMatchService) {}

  @Post('price-match-internal/links')
  @HttpCode(200)
  links(@Body() dto: ChatLinksDto): Promise<{ handled: boolean }> {
    return this.priceMatch.intake(dto);
  }
}
