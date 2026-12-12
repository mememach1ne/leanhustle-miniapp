import type { DewuResolvedProduct } from '@lean-poizon/shared';

/** «Размер» for clothes and shoes, «Вариант» for the rest (memory, kit, volume…). */
export const variantWord = (product: Pick<DewuResolvedProduct, 'variantKind'>) =>
  product.variantKind === 'variant' ? 'Вариант' : 'Размер';
