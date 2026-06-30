type VariantLike = {
  price?: unknown;
  variant_price?: unknown;
};

type ProductPricingLike = {
  base_price?: unknown;
  transfer_price?: unknown;
  default_shipping_charge?: unknown;
  platform_fee?: unknown;
  variants?: VariantLike[] | null;
};

function toNonNegativeFinite(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0) return null;
  return parsed;
}

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Final reseller-visible price priority:
 * 1) `base_price`
 * 2) `transfer_price + default_shipping_charge + platform_fee`
 * 3) first variant price
 * 4) transfer price
 * 5) 0
 */
export function resolveFinalProductPrice(product: ProductPricingLike): number {
  const basePrice = toNonNegativeFinite(product?.base_price);
  if (basePrice !== null) return roundMoney(basePrice);

  const transferPrice = toNonNegativeFinite(product?.transfer_price);
  const shippingCharge = toNonNegativeFinite(product?.default_shipping_charge);
  const platformFee = toNonNegativeFinite(product?.platform_fee);

  if (
    transferPrice !== null &&
    shippingCharge !== null &&
    platformFee !== null
  ) {
    return roundMoney(transferPrice + shippingCharge + platformFee);
  }

  const firstVariant = Array.isArray(product?.variants)
    ? product.variants[0]
    : undefined;
  const variantPrice = toNonNegativeFinite(
    firstVariant?.price ?? firstVariant?.variant_price,
  );
  if (variantPrice !== null) return roundMoney(variantPrice);

  if (transferPrice !== null) return roundMoney(transferPrice);
  return 0;
}

