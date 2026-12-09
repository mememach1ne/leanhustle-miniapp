import type {
  CartDeliveryEstimateResponse,
  CartResponse,
  DeliveryCategory,
  DewuResolvedProduct,
  ItemPriceNote,
} from '@lean-poizon/shared';
import {
  formatPriceRange,
  isPriceOutlier,
  priceRangeOf,
  skuPriceStatus,
  workingProductLink,
} from '@lean-poizon/shared';
import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { PrismaService } from '../../prisma/prisma.service';
import { estimateDeliveryFromTable } from '../pricing/data/delivery-price-table';
import { type DeliveryAdjuster, RegionalDeliveryService } from '../pricing/services/regional-delivery.service';
import { SettingsService } from '../settings/settings.service';
import { AddCartItemDto } from './dto/add-cart-item.dto';
import { UpdateCartItemQuantityDto } from './dto/update-cart-item-quantity.dto';
import { mapCartToResponse } from './mappers/cart-response.mapper';

/** The cheapest «Стандарт» (or any) option — what a client gets without choosing. */
export function defaultOption<T extends { tariff: string; deliveryRub?: number }>(options: T[]): T | undefined {
  const standard = options.filter((o) => o.tariff !== 'EXPR');
  const pool = standard.length ? standard : options;
  return [...pool].sort((a, b) => (a.deliveryRub ?? 0) - (b.deliveryRub ?? 0))[0];
}

@Injectable()
export class CartService {
  private readonly prisma: PrismaService;

  private readonly settingsService: SettingsService;
  private readonly regionalDelivery: RegionalDeliveryService;

  constructor(
    @Inject(PrismaService) prisma: PrismaService,
    @Inject(SettingsService) settingsService: SettingsService,
    @Inject(RegionalDeliveryService) regionalDelivery: RegionalDeliveryService,
  ) {
    this.prisma = prisma;
    this.settingsService = settingsService;
    this.regionalDelivery = regionalDelivery;
  }

  /**
   * Delivery estimate of the cart for every way to deliver to an address
   * (carrier × pickup point/courier × speed); deliveryRub is for `optionKey`
   * or the cheapest standard one. No address → Moscow, CDEK «Стандарт».
   */
  async getDeliveryEstimate(
    userId: string,
    addressId?: string,
    optionKey?: string,
  ): Promise<CartDeliveryEstimateResponse> {
    const address = addressId
      ? await this.prisma.deliveryAddress.findFirst({ where: { id: addressId, userId } })
      : null;
    const cart = await this.findOrCreateCart(userId);
    const { hub, options } = await this.regionalDelivery.optionsFor({
      cityId: address?.cityId,
      city: address?.city,
      region: address?.region,
      carrier: address?.carrier,
      kind: address?.kind,
      courierIndex: address?.kind === 'courier' ? address.pvzIndex : null,
    });
    const quoted = options.map((o) => ({
      key: o.key,
      carrier: o.carrier,
      kind: o.kind,
      tariff: o.tariff,
      title: o.title,
      speed: o.speed,
      deliveryRub: this.cartDelivery(cart.items, o.adjust),
      daysMin: o.daysMin,
      daysMax: o.daysMax,
    }));
    const selected = quoted.find((o) => o.key === optionKey) ?? defaultOption(quoted);
    return {
      deliveryRub: selected?.deliveryRub ?? this.cartDelivery(cart.items, null),
      hubCity: hub.name,
      options: quoted,
      selectedKey: selected?.key ?? null,
    };
  }

  private cartDelivery(
    items: Array<{
      productTitle: string;
      categoryL1: string | null;
      categoryL2: string | null;
      categoryL3: string | null;
      sizeLabel: string;
      deliveryCategory: string | null;
      deliveryRub: Prisma.Decimal;
      quantity: number;
    }>,
    adjust: DeliveryAdjuster | null,
  ): number {
    const deliveryRub = items.reduce((sum, item) => {
      const fromTable = estimateDeliveryFromTable({
        title: item.productTitle,
        categoryL1: item.categoryL1,
        categoryL2: item.categoryL2,
        categoryL3: item.categoryL3,
        size: item.sizeLabel,
        deliveryCategory: (item.deliveryCategory as DeliveryCategory | null) ?? null,
      });
      const perItem = fromTable
        ? adjust
          ? adjust(fromTable.band, fromTable.deliveryRub)
          : fromTable.deliveryRub
        : Number(item.deliveryRub);
      return sum + perItem * item.quantity;
    }, 0);
    return Math.round(deliveryRub);
  }

  async getCurrentCart(userId: string): Promise<CartResponse> {
    const cart = await this.findOrCreateCart(userId);
    const response = mapCartToResponse(cart);
    // Estimate for the optional RAKETA insurance (1% of goods, paid with delivery).
    const goodsYuan = cart.items.reduce((sum, item) => sum + Number(item.priceYuan) * item.quantity, 0);
    if (goodsYuan > 0) {
      const settings = await this.settingsService.getCurrentSettings();
      response.summary.insuranceRub = Math.ceil(goodsYuan * Number(settings.cnyToRub) * 0.01);
    }
    return response;
  }

  async addItem(userId: string, dto: AddCartItemDto): Promise<CartResponse> {
    const cart = await this.findOrCreateCart(userId);
    const quantity = dto.quantity ?? 1;
    const note = await this.priceNoteFor(dto);

    const existingItem = await this.prisma.cartItem.findUnique({
      where: {
        cartId_dwSkuId: {
          cartId: cart.id,
          dwSkuId: dto.dwSkuId,
        },
      },
    });

    if (existingItem) {
      await this.prisma.cartItem.update({
        where: { id: existingItem.id },
        data: {
          quantity: {
            increment: quantity,
          },
          // A price typed again replaces the earlier one (the client fixed a typo).
          ...(note.priceNote === 'client_price'
            ? {
                priceYuan: new Prisma.Decimal(dto.priceYuan),
                totalUsd: new Prisma.Decimal(dto.totalUsd),
                deliveryRub: new Prisma.Decimal(dto.deliveryRub),
                dutyRub: new Prisma.Decimal(dto.dutyRub),
                ...note,
              }
            : {}),
        },
      });
    } else {
      await this.prisma.cartItem.create({
        data: {
          cartId: cart.id,
          dewuLink: workingProductLink(dto.dewuLink),
          dwSpuId: dto.dwSpuId,
          dwSkuId: dto.dwSkuId,
          productTitle: dto.productTitle,
          productImage: dto.productImage,
          categoryL1: dto.categoryL1,
          categoryL2: dto.categoryL2,
          categoryL3: dto.categoryL3,
          sizeLabel: dto.size,
          versionLabel: dto.version,
          priceYuan: new Prisma.Decimal(dto.priceYuan),
          totalUsd: new Prisma.Decimal(dto.totalUsd),
          deliveryRub: new Prisma.Decimal(dto.deliveryRub),
          dutyRub: new Prisma.Decimal(dto.dutyRub),
          categoryGroup: dto.categoryGroup,
          deliveryCategory: dto.deliveryCategory,
          estimatedWeightKg: new Prisma.Decimal(dto.estimatedWeightKg),
          quantity,
          ...note,
        },
      });
    }

    return this.getCurrentCart(userId);
  }

  /** What staff should check before buying this item — from the product as the client saw it. */
  private async priceNoteFor(
    dto: AddCartItemDto,
  ): Promise<{ priceNote: ItemPriceNote | null; priceRange: string | null }> {
    const row = await this.prisma.productCache.findUnique({ where: { dwSpuId: dto.dwSpuId } });
    const product = row ? (row.payload as unknown as DewuResolvedProduct) : null;
    const sku = product?.skus.find((s) => s.dwSkuId === dto.dwSkuId);

    // «manual-…» = the calculator's manual mode, the price is always typed there.
    if (dto.clientPrice || dto.dwSpuId.startsWith('manual') || (sku && !sku.isAvailable)) {
      const range = product ? priceRangeOf(product) : null;
      return {
        priceNote: 'client_price',
        priceRange: range && isPriceOutlier(dto.priceYuan, range) ? formatPriceRange(range) : null,
      };
    }
    const unconfirmed = sku && skuPriceStatus(sku) === 'stock_unconfirmed';
    return { priceNote: unconfirmed ? 'stock_unconfirmed' : null, priceRange: null };
  }

  async updateItemQuantity(
    userId: string,
    itemId: string,
    dto: UpdateCartItemQuantityDto,
  ): Promise<CartResponse> {
    const item = await this.getOwnedCartItem(userId, itemId);

    if (dto.quantity < 0) {
      throw new BadRequestException('Количество не может быть отрицательным.');
    }

    if (dto.quantity === 0) {
      await this.prisma.cartItem.delete({
        where: { id: item.id },
      });

      return this.getCurrentCart(userId);
    }

    await this.prisma.cartItem.update({
      where: { id: item.id },
      data: {
        quantity: dto.quantity,
      },
    });

    return this.getCurrentCart(userId);
  }

  async removeItem(userId: string, itemId: string): Promise<CartResponse> {
    const item = await this.getOwnedCartItem(userId, itemId);

    await this.prisma.cartItem.delete({
      where: { id: item.id },
    });

    return this.getCurrentCart(userId);
  }

  private async findOrCreateCart(userId: string) {
    return this.prisma.cart.upsert({
      where: { userId },
      update: {},
      create: { userId },
      include: {
        items: {
          orderBy: {
            createdAt: 'desc',
          },
        },
      },
    });
  }

  private async getOwnedCartItem(userId: string, itemId: string) {
    const item = await this.prisma.cartItem.findFirst({
      where: {
        id: itemId,
        cart: {
          userId,
        },
      },
    });

    if (!item) {
      throw new NotFoundException('Позиция корзины не найдена.');
    }

    return item;
  }
}
