import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module';
import { SettingsModule } from '../settings/settings.module';
import { CatalogController } from './catalog.controller';
import { CatalogService } from './catalog.service';
import { CatalogCrawlService } from './services/catalog-crawl.service';
import { CatalogEngineClientService } from './services/catalog-engine-client.service';
import { CatalogFeedService } from './services/catalog-feed.service';
import { CatalogPhotoSearchService } from './services/catalog-photo-search.service';
import { CatalogQueryService } from './services/catalog-query.service';
import { CatalogSyncService } from './services/catalog-sync.service';
import { UserTasteService } from './services/user-taste.service';

@Module({
  imports: [AuthModule, SettingsModule],
  controllers: [CatalogController],
  providers: [
    CatalogService,
    CatalogEngineClientService,
    CatalogSyncService,
    CatalogQueryService,
    CatalogCrawlService,
    CatalogPhotoSearchService,
    UserTasteService,
    CatalogFeedService,
  ],
  exports: [CatalogSyncService, CatalogEngineClientService, UserTasteService],
})
export class CatalogModule {}
