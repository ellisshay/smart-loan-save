import { describe, expect, it } from "vitest";
import { pickWaitingPaymentCase, routeOpenCase } from "./intakeEntry";

const row = (patch: Partial<Parameters<typeof routeOpenCase>[0]>) => ({
  id: "c1",
  case_type: "new",
  status: "Draft",
  intake_complete: false,
  payment_succeeded: false,
  goal: null,
  ...patch,
});

describe("intake without a case id", () => {
  it("resumes a draft that was not submitted", () => {
    expect(routeOpenCase(row({}))).toEqual({ kind: "resume", caseId: "c1", caseType: "new", goal: null });
  });

  it("sends a submitted or unpaid case to payment instead of opening another", () => {
    expect(routeOpenCase(row({ status: "WaitingForPayment", intake_complete: true })).kind).toBe("payment");
    expect(routeOpenCase(row({ status: "Draft", intake_complete: true })).kind).toBe("payment");
  });

  it("does not treat a paid case as the open one", () => {
    expect(routeOpenCase(row({ status: "PaymentSucceeded", payment_succeeded: true, intake_complete: true })).kind).toBe("create");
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
