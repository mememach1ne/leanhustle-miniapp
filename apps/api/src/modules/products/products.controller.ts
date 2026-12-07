import type { DewuResolvedProduct } from '@lean-poizon/shared';
import { Body, Controller, Get, Inject, Param, Post, UseGuards } from '@nestjs/common';
import type { User } from '@prisma/client';

import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { UserTasteService } from '../catalog/services/user-taste.service';
import { ResolveProductDto } from './dto/resolve-product.dto';
import { ProductsService } from './products.service';

@Controller('products')
@UseGuards(JwtAuthGuard)
export class ProductsController {
  private readonly productsService: ProductsService;

  constructor(
    @Inject(ProductsService) productsService: ProductsService,
    @Inject(UserTasteService) private readonly taste: UserTasteService,
  ) {
    this.productsService = productsService;
  }

  @Post('resolve')
  // Rate limiting is enforced inside the service so staff can bypass it
  // and so cache hits don't count against the quota.
  async resolveProduct(
    @Body() dto: ResolveProductDto,
    @CurrentUser() user: User,
  ): Promise<DewuResolvedProduct> {
    const product = await this.productsService.resolveProduct(dto, user);
    this.taste.recordView(user.id, product);
    return product;
  }

  /** Opens a card from the "Магазин" storefront — spuId is already known, no link to parse. */
  @Get('by-spu-id/:spuId')
  async resolveBySpuId(
    @Param('spuId') spuId: string,
    @CurrentUser() user: User,
  ): Promise<DewuResolvedProduct> {
    const product = await this.productsService.resolveBySpuId(spuId, user);
    this.taste.recordView(user.id, product);
    return product;
  }
}
