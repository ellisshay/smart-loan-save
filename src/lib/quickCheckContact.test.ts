import { describe, expect, it } from "vitest";
import { formatAmount, israeliMobileError, parseAmount, quickCheckContactSchema, toLocalIsraeliMobile } from "./quickCheckContact";

describe("quick check contact gate", () => {
  it("requires a name before mixes", () => {
    expect(quickCheckContactSchema.safeParse({ firstName: "", phone: "0501234567" }).success).toBe(false);
  });
  it("requires a valid phone before mixes", () => {
    expect(quickCheckContactSchema.safeParse({ firstName: "דנה", phone: "" }).success).toBe(false);
    expect(quickCheckContactSchema.safeParse({ firstName: "דנה", phone: "123" }).success).toBe(false);
  });
  it("normalizes an Israeli contact", () => {
    expect(quickCheckContactSchema.parse({ firstName: " דנה ", phone: "050-123-4567" })).toEqual({ firstName: "דנה", phone: "0501234567" });
  });
  it("rejects letters and accepts a local or +972 mobile", () => {
    expect(israeliMobileError("abc")).toBe("נא להזין מספר טלפון תקין");
    expect(israeliMobileError("050-123-4567")).toBeNull();
    expect(israeliMobileError("+972501234567")).toBeNull();
  });
  it("stores the mobile as a local 05 number", () => {
    expect(toLocalIsraeliMobile("+972501234567")).toBe("0501234567");
    expect(toLocalIsraeliMobile("050-123-4567")).toBe("0501234567");
    expect(toLocalIsraeliMobile("abc")).toBeNull();
  });
  it("keeps comma-separated amounts numeric", () => {
    expect(formatAmount(1400000)).toBe("1,400,000");
    expect(parseAmount("1,400,000")).toBe(1400000);
    expect(parseAmount("1e9")).toBeNull();
  });
});