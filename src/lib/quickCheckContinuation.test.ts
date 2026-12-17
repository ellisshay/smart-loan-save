import { beforeEach, describe, expect, it, vi } from "vitest";
import { quickCheckCasePath, restoreQuickCheckForCase } from "./quickCheckContinuation";
import { supabase } from "@/integrations/supabase/client";
import { quizToIntake } from "@/hooks/useIntakeForm";

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { functions: { invoke: vi.fn() } },
}));

describe("quick-check continuation into a case", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.mocked(supabase.functions.invoke).mockReset();
  });

  it("keeps the case destination and the inquiry token together", () => {
    expect(quickCheckCasePath("123e4567-e89b-42d3-a456-426614174000"))
      .toBe("/intake?quickCheck=123e4567-e89b-42d3-a456-426614174000");
  });

  it("restores the server-owned answers and preserves newer result preferences", async () => {
    const token = "123e4567-e89b-42d3-a456-426614174000";
    localStorage.setItem("easymort_quick_check", JSON.stringify({
      token,
      answers: { firstName: "ישן", targetPayment: 8600 },
      mixes: [{ name: "תמהיל מאוזן" }],
    }));
    vi.mocked(supabase.functions.invoke).mockResolvedValue({
      data: { ok: true, answers: { goal: "refi", firstName: "דנה", phone: "055-996-1997" } },
      error: null,
    });

    const restored = await restoreQuickCheckForCase(token);

    expect(supabase.functions.invoke).toHaveBeenCalledWith("quick-check-continue", { body: { token } });
    expect(restored.answers).toMatchObject({ goal: "refi", firstName: "דנה", targetPayment: 8600 });
    expect(JSON.parse(localStorage.getItem("easymort_quick_check") || "{}").mixes).toHaveLength(1);
  });

  it("does not carry mixes or metrics from a different inquiry", async () => {
    localStorage.setItem("easymort_quick_check", JSON.stringify({
      token: "previous-token",
      answers: { goal: "first", targetPayment: 7000 },
      mixes: [{ name: "תמהיל ישן" }], ltv: 65, dti: 22,
    }));
    vi.mocked(supabase.functions.invoke).mockResolvedValue({
      data: { ok: true, answers: { goal: "refi", firstName: "דנה" } }, error: null,
    });

    const restored = await restoreQuickCheckForCase("123e4567-e89b-42d3-a456-426614174000");

    expect(restored).not.toHaveProperty("mixes");
    expect(restored).not.toHaveProperty("ltv");
    expect(restored).not.toHaveProperty("dti");
    expect(restored.answers).toEqual({ goal: "refi", firstName: "דנה" });
  });

  it("blocks every cached questionnaire prefill after a rejected continuation", () => {
    localStorage.setItem("easymort_quick_check", JSON.stringify({ answers: { goal: "first", firstName: "לא מאומת" } }));
    localStorage.setItem("easymort_quiz", JSON.stringify({ purpose: "new", salary_net: 40000 }));
    localStorage.setItem("easymort_balance_check", JSON.stringify({ tracks: [{ type: "prime", balance: 500000 }] }));
    expect(quizToIntake(false)).toEqual({});
  });

  it("does not create a local continuation when ownership validation fails", async () => {
    vi.mocked(supabase.functions.invoke).mockResolvedValue({ data: null, error: new Error("forbidden") });
    await expect(restoreQuickCheckForCase("123e4567-e89b-42d3-a456-426614174000")).rejects.toThrow("quick_check_restore_failed");
    expect(localStorage.getItem("easymort_quick_check")).toBeNull();
  });
});

import { mergePrefill, quizToIntake } from "@/hooks/useIntakeForm";

describe("quick check answers reach the property step", () => {
  it("fills city, price, equity and deal type, and the client can still change them", () => {
    localStorage.setItem("easymort_quick_check", JSON.stringify({ answers: { goal: "first", propertyType: "apartment", city: "נתניה", value: 2_850_000, equity: 1_800_000, firstName: "דנה", phone: "0501234567" } }));
    const prefill = quizToIntake();
    localStorage.removeItem("easymort_quick_check");
    expect(prefill.property).toEqual({ transactionType: "second_hand", propertyCity: "נתניה", purchasePrice: 2_850_000, ownEquity: 1_800_000, requestedMortgage: 1_050_000 });
    // A draft whose property step was autosaved empty must not hide the answers
    const merged = mergePrefill(prefill, { property: { propertyCity: "", purchasePrice: null, ownEquity: NaN, signingDate: "" }, quick_check: { answers: { value: 1 } } });
    expect(merged.property).toMatchObject({ propertyCity: "נתניה", purchasePrice: 2_850_000, ownEquity: 1_800_000, requestedMortgage: 1_050_000 });
    expect(merged.quick_check.answers.value).toBe(2_850_000);
    // A value the client already saved in the case wins
    expect(mergePrefill(prefill, { property: { purchasePrice: 2_700_000 } }).property.purchasePrice).toBe(2_700_000);
  });
});
