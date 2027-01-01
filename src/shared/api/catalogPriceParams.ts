/** The initial/reset range means no price filter, including products without a price. */
export function catalogPriceParams(
  min: number,
  max: number,
): Record<string, string> {
  if (min === 0 && max === 100_000) return {};
  return { minPrice: String(min), maxPrice: String(max) };
}
