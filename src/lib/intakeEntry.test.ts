import { describe, expect, it } from "vitest";
import { chooseOpenCase, intakeDataScore, pickWaitingPaymentCase, routeOpenCase, type OpenCaseRow } from "./intakeEntry";

const row = (patch: Partial<OpenCaseRow> & Pick<OpenCaseRow, "id">): OpenCaseRow => ({
  case_type: "new",
  status: "Draft",
  intake_complete: false,
  payment_succeeded: false,
  goal: null,
  intake_data: {},
  updated_at: "2026-12-01T00:00:00Z",
  ...patch,
});

describe("intake without a case id", () => {
  it("resumes a draft that was not submitted", () => {
    expect(routeOpenCase(row({ id: "c1" }))).toMatchObject({ kind: "resume", caseId: "c1", caseType: "new" });
  });

  const readyDocs = ["id_card", "payslips", "bank_statements", "purchase_contract"];

  it("sends a submitted case with its documents in place to payment", () => {
    expect(chooseOpenCase([row({ id: "c1", status: "WaitingForPayment", intake_complete: true })], { c1: readyDocs }).kind).toBe("payment");
    expect(chooseOpenCase([row({ id: "c1", status: "Draft", intake_complete: true })], { c1: readyDocs }).kind).toBe("payment");
  });

  it.each(["PaymentSucceeded", "InAnalysis", "BankOfferReceived", "ClosedWon"])("opens the dashboard for a paid documented case in %s", (status) => {
    expect(chooseOpenCase([row({ id: "c1", status, payment_succeeded: true, intake_complete: true })], { c1: readyDocs })).toEqual({ kind: "dashboard", caseId: "c1" });
  });

  it("keeps a paid documented case ahead of a leftover empty draft", () => {
    expect(chooseOpenCase([
      row({ id: "empty", updated_at: "2026-12-18T00:00:00Z" }),
      row({ id: "paid", payment_succeeded: true, intake_complete: true }),
    ], { paid: readyDocs })).toEqual({ kind: "dashboard", caseId: "paid" });
  });

  it("opens the latest edited paid case when several have their documents", () => {
    expect(chooseOpenCase([
      row({ id: "older", payment_succeeded: true, updated_at: "2026-12-01T00:00:00Z" }),
      row({ id: "newer", payment_succeeded: true, updated_at: "2026-12-17T00:00:00Z" }),
    ], { older: readyDocs, newer: readyDocs })).toEqual({ kind: "dashboard", caseId: "newer" });
  });

  it("still shows the new-case gate when no cases exist", () => {
    expect(chooseOpenCase([])).toEqual({ kind: "create" });
  });

  it("prefers a case waiting for payment over a newer empty draft", () => {
    const route = chooseOpenCase([
      row({ id: "draft", updated_at: "2026-12-17T00:00:00Z", intake_data: {} }),
      row({ id: "pay", status: "WaitingForPayment", intake_complete: true, updated_at: "2026-12-10T00:00:00Z" }),
    ], { pay: ["id_card", "payslips", "bank_statements", "purchase_contract"] });
    expect(route).toEqual({ kind: "payment", caseId: "pay" });
  });

  it("opens the documents step when a submitted or paid case still has a required file", () => {
    const waiting = chooseOpenCase([
      row({ id: "draft", updated_at: "2026-12-17T00:00:00Z" }),
      row({ id: "pay", status: "WaitingForPayment", intake_complete: true, updated_at: "2026-12-10T00:00:00Z" }),
    ], { pay: ["id_card"] });
    expect(waiting).toMatchObject({ kind: "resume", caseId: "pay", stepKey: "documents" });

    const paid = chooseOpenCase([
      row({ id: "paid", status: "WaitingForDocs", payment_succeeded: true, intake_complete: true }),
    ], { paid: [] });
    expect(paid).toMatchObject({ kind: "resume", caseId: "paid", stepKey: "documents" });
  });

  it("keeps a file promised for later from blocking payment", () => {
    const route = chooseOpenCase([
      row({
        id: "pay",
        status: "WaitingForPayment",
        intake_complete: true,
        intake_data: { deferred_docs: ["payslips", "bank_statements", "purchase_contract"] },
      }),
    ], { pay: ["id_card"] });
    expect(route).toEqual({ kind: "payment", caseId: "pay" });
  });

  it("among drafts, keeps the fuller one, then the latest edit", () => {
    const fuller = chooseOpenCase([
      row({ id: "empty", updated_at: "2026-12-17T00:00:00Z", intake_data: {} }),
      row({ id: "full", updated_at: "2026-12-01T00:00:00Z", intake_data: { personal: { borrower1: { firstName: "דנה", phone: "0501234567" } } } }),
    ]);
    expect(fuller).toMatchObject({ kind: "resume", caseId: "full" });

    const newest = chooseOpenCase([
      row({ id: "older", updated_at: "2026-12-01T00:00:00Z", intake_data: { personal: { borrower1: { firstName: "א" } } } }),
      row({ id: "newer", updated_at: "2026-12-17T00:00:00Z", intake_data: { personal: { borrower1: { firstName: "ב" } } } }),
    ]);
    expect(newest).toMatchObject({ kind: "resume", caseId: "newer" });
  });
});

describe("how much of a draft counts", () => {
  it("ignores an empty shell and a copied quick check snapshot", () => {
    expect(intakeDataScore({})).toBe(0);
    expect(intakeDataScore({ quick_check: { answers: { city: "חיפה" } } })).toBe(0);
    expect(intakeDataScore({ property: { propertyCity: "חיפה", purchasePrice: 100 } })).toBe(2);
  });
});

describe("payment without a case id", () => {
  it("picks the only case that is waiting for payment", () => {
    expect(pickWaitingPaymentCase([{ id: "a", case_number: "CASE-1", case_type: "new" }])).toEqual({ kind: "one", caseId: "a" });
  });
  it("asks when several are waiting and explains when none are", () => {
    expect(pickWaitingPaymentCase([
      { id: "a", case_number: "CASE-1", case_type: "new" },
      { id: "b", case_number: "CASE-2", case_type: "refi" },
    ]).kind).toBe("many");
    expect(pickWaitingPaymentCase([]).kind).toBe("none");
  });
});
