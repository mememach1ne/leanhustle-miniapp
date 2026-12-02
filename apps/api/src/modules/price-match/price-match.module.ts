import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module';
import { CatalogModule } from '../catalog/catalog.module';
import { ChatCalcModule } from '../chat-calc/chat-calc.module';
import { SettingsModule } from '../settings/settings.module';
import { PriceMatchInternalController } from './price-match-internal.controller';
import { PriceMatchService } from './price-match.service';
import { WildberriesClientService } from './wildberries-client.service';

/** Test (owner only): a Wildberries link → the same product on Poizon. */
@Module({
  imports: [AuthModule, CatalogModule, ChatCalcModule, SettingsModule],
  controllers: [PriceMatchInternalController],
  providers: [PriceMatchService, WildberriesClientService],
})
export class PriceMatchModule {}
