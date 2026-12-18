import { describe, expect, it } from "vitest";
import { caseSummaryHtml, summaryCooldownLeft, summaryDocLabel, DRAFT_NOTICE } from "../../supabase/functions/_shared/caseSummary";
import { readFileSync } from "node:fs";
import { REQUIRED_DOCS_NEW, REQUIRED_DOCS_REFI } from "@/types/intake";
import { DRAFT_NOTICE as UI_NOTICE } from "@/components/intake/CaseSummaryEmail";

const intake = {
  personal: { borrowerCount: "1", borrower1: { firstName: "דנה", lastName: "<b>כהן</b>", idNumber: "123456782", birthDate: "1990-01-01", phone: "0501234567" } },
  property: { propertyCity: "נתניה", purchasePrice: 2700000, ownEquity: 1000000, requestedMortgage: 1700000, transactionType: "second_hand" },
};

describe("case summary email", () => {
  const html = caseSummaryHtml({ case_number: "CASE-1", case_type: "new", intake_data: intake }, [
    { label: "חוזה רכישה", state: "missing" }, { label: "תעודות זהות", fileName: "id.pdf", state: "uploaded" },
  ]);
  it("lists the details the client entered", () => {
    expect(html).toContain("נתניה");
    expect(html).toContain("2,700,000");
    expect(html).toContain("1,700,000");
    expect(html).toContain("דירה יד שנייה");
    expect(html).toContain("טרם הועלה");
    expect(html).toContain("id.pdf");
  });
  it("never puts ID numbers or birth dates in the email", () => {
    expect(html).not.toContain("123456782");
    expect(html).not.toContain("1990-01-01");
  });
  it("escapes what the client typed", () => {
    expect(html).not.toContain("<b>כהן</b>");
  });
  it("tells the client the steps are saved for 72 hours, same wording as the form", () => {
    expect(DRAFT_NOTICE).toContain("72 שעות");
    expect(html).toContain(DRAFT_NOTICE);
    expect(UI_NOTICE).toBe(DRAFT_NOTICE);
  });
  it("allows one summary email per minute per case", () => {
    const now = Date.parse("2026-12-17T10:00:00Z");
    expect(summaryCooldownLeft(undefined, now)).toBe(0);
    expect(summaryCooldownLeft("2026-12-17T09:59:30Z", now)).toBe(30);
    expect(summaryCooldownLeft("2026-12-17T09:58:59Z", now)).toBe(0);
  });
});

describe("document names in the summary email", () => {
  it("come from the server and match the names shown in the form", () => {
    for (const d of REQUIRED_DOCS_NEW) expect(summaryDocLabel(d.type, "new")).toBe(d.label);
    for (const d of REQUIRED_DOCS_REFI) expect(summaryDocLabel(d.type, "refi")).toBe(d.label);
  });
  it("ignores unknown document types and any text sent with the request", () => {
    expect(summaryDocLabel("לחצו כאן", "new")).toBeNull();
    expect(summaryDocLabel("constructor", "new")).toBeNull();
    const src = readFileSync("supabase/functions/case-summary-email/index.ts", "utf8");
    expect(src).not.toMatch(/d\.label|label: z\./);
  });
});
