import type { CatalogProductDto } from '@lean-poizon/shared';
import type { CatalogProduct } from '@prisma/client';

export function mapCatalogProduct(row: CatalogProduct): CatalogProductDto {
  return {
    spuId: row.spuId,
    title: row.title,
    article: row.article,
    imageUrl: row.imageUrl,
    priceUsd: Number(row.priceUsd),
    priceCny: Number(row.priceCny),
    soldText: row.soldText,
    soldRank: row.soldRank,
  };
}
