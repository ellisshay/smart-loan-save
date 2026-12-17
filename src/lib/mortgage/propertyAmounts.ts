/** Purchase price, own equity and requested mortgage describe one deal: price = equity + mortgage. */
export type PropertyAmountField = "purchasePrice" | "ownEquity" | "requestedMortgage";
export type PropertyAmounts = Partial<Record<PropertyAmountField, number>>;

const known = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0;

/**
 * When the client edits one of the three amounts, returns the one other amount that must follow it.
 * Editing the price or the equity recalculates the mortgage; editing the mortgage recalculates the equity.
 * Nothing is derived while a needed amount is missing, and a derived amount never goes below zero.
 */
export function linkPropertyAmounts(changed: PropertyAmountField, v: PropertyAmounts): PropertyAmounts {
  const { purchasePrice: price, ownEquity: equity, requestedMortgage: mortgage } = v;
  if (!known(price) || price <= 0) return {};
  if (changed === "requestedMortgage") return known(mortgage) ? { ownEquity: Math.max(0, price - mortgage) } : {};
  if (known(equity)) return { requestedMortgage: Math.max(0, price - equity) };
  if (changed === "purchasePrice" && known(mortgage)) return { ownEquity: Math.max(0, price - mortgage) };
  return {};
}
