import { describe, it, expect } from "vitest";
import { adminCaseContinuePath, adminIntakeOverview, savedAnswerRows } from "@/lib/adminIntakeOverview";

describe("admin saved case overview", () => {
  it("opens existing staff-editable pages without creating a case", () => {
    expect(adminCaseContinuePath("case-1", "current_mortgage")).toBe("/intake?caseId=case-1&step=current_mortgage");
    expect(adminCaseContinuePath("case-1", "summary")).toBe("/intake?caseId=case-1&step=summary");
    expect(adminCaseContinuePath("case-1", "documents")).toBe("/intake?caseId=case-1&step=documents");
  });
  it("shows the saved step without treating earlier navigation as completion", () => {
    const overview = adminIntakeOverview({ property: { purchasePrice: 2700000 } }, "new", 5);
    expect(overview.current?.key).toBe("mortgage_request");
    expect(overview.sections.find(s => s.key === "property")?.state).toBe("מולא חלקית");
    expect(overview.sections.find(s => s.key === "personal")?.state).toBe("טרם מולא");
  });
  it("resolves refinance steps independently and keeps invalid legacy positions unknown", () => {
    expect(adminIntakeOverview({}, "refi", 2).current?.key).toBe("current_mortgage");
    expect(adminIntakeOverview({}, "new", 99).current).toBeNull();
  });
  it("retains nested borrower, loan and track answers including zero and false", () => {
    const rows = savedAnswerRows({ borrowerCount: "2", borrower2: { firstName: "שרה" }, existingLoans: [{ balance: 0, monthlyPayment: 2000 }], tracks: [{ interestRate: 4.5 }], confirmTruthful: false });
    expect(rows).toContainEqual({ label: "לווה 2 · שם פרטי", value: "שרה" });
    expect(rows).toContainEqual({ label: "הלוואות קיימות 1 · יתרה", value: "0" });
    expect(rows).toContainEqual({ label: "הלוואות קיימות 1 · החזר חודשי", value: "2,000" });
    expect(rows).toContainEqual({ label: "מסלולי משכנתא 1 · ריבית (%)", value: "4.5" });
    expect(rows).toContainEqual({ label: "אישור נכונות המידע", value: "לא" });
  });
  it("does not reintroduce removed borrowers or expose signature payloads", () => {
    const rows = savedAnswerRows({ borrowerCount: "1", borrower2: { firstName: "ישן" }, signature: "data:image/png;base64,secret", purchasePrice: 2700000 });
    expect(rows.some(r => r.value === "ישן")).toBe(false);
    expect(rows).toContainEqual({ label: "חתימה", value: "נחתם" });
    expect(rows).toContainEqual({ label: "מחיר רכישה", value: "2,700,000" });
  });
  it("keeps complete answers distinct from partial saved objects", () => {
    const overview = adminIntakeOverview({ equity: { amount: 500000, sources: ["savings"], inAccount: "yes" } }, "new", 0);
    expect(overview.sections.find(s => s.key === "equity")?.state).toBe("הושלם");
  });
});