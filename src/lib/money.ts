// Core money rules. All amounts are whole poisha; quantities are whole units.

/**
 * Weighted average buying cost per unit.
 * new average = (oldQty x oldAvg + newQty x newRate) / (oldQty + newQty)
 * Rounded to the nearest poisha.
 */
export function weightedAverageCost(
  oldQty: number,
  oldAvg: number,
  newQty: number,
  newRate: number,
): number {
  const total = oldQty + newQty;
  if (newQty <= 0) return oldAvg;
  if (oldQty <= 0 || total <= 0) return newRate;
  return Math.round((oldQty * oldAvg + newQty * newRate) / total);
}

/**
 * Spread a whole-sale discount over lines by their value.
 * Uses the largest-remainder method so the shares add up exactly to the discount.
 */
export function allocateDiscount(lineTotals: number[], discount: number): number[] {
  const sum = lineTotals.reduce((a, b) => a + b, 0);
  if (discount <= 0 || sum <= 0) return lineTotals.map(() => 0);
  const capped = Math.min(discount, sum);
  const raw = lineTotals.map((t) => (t * capped) / sum);
  const shares = raw.map(Math.floor);
  let left = capped - shares.reduce((a, b) => a + b, 0);
  const order = raw
    .map((r, i) => ({ i, frac: r - Math.floor(r) }))
    .sort((a, b) => b.frac - a.frac);
  for (const { i } of order) {
    if (left <= 0) break;
    shares[i] += 1;
    left -= 1;
  }
  return shares;
}

/** Gross profit of one sale line = selling total - discount share - saved cost. */
export function lineProfit(
  unitPrice: number,
  qty: number,
  discountShare: number,
  cost: number,
): number {
  return unitPrice * qty - discountShare - cost;
}
