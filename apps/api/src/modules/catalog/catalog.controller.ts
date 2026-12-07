import type { CatalogListResponse, CatalogPhotoSearchResponse } from '@lean-poizon/shared';
import { Body, Controller, Get, HttpCode, Inject, Post, Query, UseGuards } from '@nestjs/common';
import type { User } from '@prisma/client';
import { IsString, MaxLength } from 'class-validator';

import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CatalogService } from './catalog.service';
import { CatalogQueryDto } from './dto/catalog-query.dto';
import { CatalogSearchQueryDto } from './dto/catalog-search-query.dto';
import { CatalogFeedService } from './services/catalog-feed.service';
import { CatalogPhotoSearchService } from './services/catalog-photo-search.service';

export class CatalogPhotoSearchDto {
  /** data:image/jpeg;base64,… — the shop shrinks the photo to ≤ 1024 px first. */
  @IsString()
  @MaxLength(4_500_000)
  image!: string;
}

@Controller('catalog')
@UseGuards(JwtAuthGuard)
export class CatalogController {
  private readonly catalogService: CatalogService;

  constructor(
    @Inject(CatalogService) catalogService: CatalogService,
    @Inject(CatalogPhotoSearchService) private readonly photoSearch: CatalogPhotoSearchService,
    @Inject(CatalogFeedService) private readonly feed: CatalogFeedService,
  ) {
    this.catalogService = catalogService;
  }

  /** «Найти по фото» — what the photo shows and the closest cards. */
  @Post('photo-search')
  @HttpCode(200)
  photo(
    @CurrentUser() user: User,
    @Body() dto: CatalogPhotoSearchDto,
  ): Promise<CatalogPhotoSearchResponse> {
    return this.photoSearch.search(user.id, dto.image);
  }

  /** Shop opening feed; with `seed` (new on every opening) — the client's own «Для вас». */
  @Get()
  async list(
    @CurrentUser() user: User,
    @Query() query: CatalogQueryDto,
  ): Promise<CatalogListResponse> {
    return this.catalogService.list(
      query.page ?? 1,
      query.limit ?? 30,
      query.sort ?? 'best',
      user.id,
      query.seed,
    );
  }

  /** «Идеи подарков» for the New Year shop. */
  @Get('gifts')
  gifts(@CurrentUser() user: User, @Query('seed') seed?: string): Promise<CatalogListResponse> {
    return this.feed.gifts(user.id, seed && /^[a-z0-9]{4,16}$/i.test(seed) ? seed : 'gift');
  }

  /** Фильтры/поиск — категория (тип) и/или свободный текст (в т.ч. бренд). */
  @Get('search')
  async search(
    @CurrentUser() user: User,
    @Query() query: CatalogSearchQueryDto,
  ): Promise<CatalogListResponse> {
    return this.catalogService.search(
      query.brand,
      query.type,
      query.q,
      query.sort ?? 'best',
      query.page ?? 1,
      query.limit ?? 30,
      user.id,
    );
  }
}
