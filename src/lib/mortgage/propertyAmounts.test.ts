import { describe, expect, it } from "vitest";
import { linkPropertyAmounts } from "./propertyAmounts";

describe("linked property amounts", () => {
  it("price 2,700,000 with equity 1,000,000 requires a 1,700,000 mortgage", () => {
    expect(linkPropertyAmounts("ownEquity", { purchasePrice: 2_700_000, ownEquity: 1_000_000, requestedMortgage: 1_100_000 })).toEqual({ requestedMortgage: 1_700_000 });
    expect(linkPropertyAmounts("purchasePrice", { purchasePrice: 2_700_000, ownEquity: 1_000_000 })).toEqual({ requestedMortgage: 1_700_000 });
  });
  it("changing the mortgage updates the equity", () => {
    expect(linkPropertyAmounts("requestedMortgage", { purchasePrice: 2_700_000, ownEquity: 1_000_000, requestedMortgage: 1_100_000 })).toEqual({ ownEquity: 1_600_000 });
  });
  it("derives nothing without a price and never goes below zero", () => {
    expect(linkPropertyAmounts("ownEquity", { ownEquity: 500_000 })).toEqual({});
    expect(linkPropertyAmounts("ownEquity", { purchasePrice: 1_000_000, ownEquity: 1_500_000 })).toEqual({ requestedMortgage: 0 });
    expect(linkPropertyAmounts("requestedMortgage", { purchasePrice: 1_000_000, requestedMortgage: NaN })).toEqual({});
  });
});
