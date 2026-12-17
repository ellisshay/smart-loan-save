import { describe, expect, it } from "vitest";
import { propertySchema } from "./intake";

describe("property step messages stay in Hebrew", () => {
  it("asks for a deal type and an amount instead of Zod's English defaults", () => {
    const parsed = propertySchema.safeParse({
      transactionType: "",
      propertyCity: "תל אביב",
      purchasePrice: Number.NaN,
      ownEquity: Number.NaN,
      requestedMortgage: Number.NaN,
    });
    expect(parsed.success).toBe(false);
    if (parsed.success) return;
    const messages = parsed.error.issues.map((issue) => issue.message);
    expect(messages).toContain("נא לבחור סוג עסקה");
    expect(messages).toContain("נא להזין סכום");
    expect(messages.join(" ")).not.toMatch(/Invalid enum|Expected number|received nan/i);
  });
});
