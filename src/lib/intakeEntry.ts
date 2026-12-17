/** Where /intake should send someone who did not ask for a brand new case. */

export type OpenCaseRow = {
  id: string;
  case_type: string | null;
  status: string | null;
  intake_complete: boolean | null;
  payment_succeeded: boolean | null;
  goal: string | null;
};

export type IntakeRoute =
  | { kind: "resume"; caseId: string; caseType: "new" | "refi"; goal: string | null }
  | { kind: "payment"; caseId: string }
  | { kind: "status"; caseId: string }
  | { kind: "create" };

export function routeOpenCase(row: OpenCaseRow | null | undefined): IntakeRoute {
  if (!row?.id || row.payment_succeeded) return { kind: "create" };
  const status = row.status || "";
  const open = status === "Draft" || status === "WaitingForPayment";
  if (!open) return { kind: "create" };
  const submitted = !!row.intake_complete || status === "WaitingForPayment";
  if (!submitted && status === "Draft") {
    return {
      kind: "resume",
      caseId: row.id,
      caseType: row.case_type === "refi" ? "refi" : "new",
      goal: row.goal,
    };
  }
  if (status === "WaitingForPayment" || (row.intake_complete && !row.payment_succeeded)) {
    return { kind: "payment", caseId: row.id };
  }
  return { kind: "status", caseId: row.id };
}

export type WaitingPaymentCase = {
  id: string;
  case_number: string | null;
  case_type: string | null;
};

export function pickWaitingPaymentCase(rows: WaitingPaymentCase[]):
  | { kind: "one"; caseId: string }
  | { kind: "many"; rows: WaitingPaymentCase[] }
  | { kind: "none" } {
  if (rows.length === 1) return { kind: "one", caseId: rows[0].id };
  if (rows.length > 1) return { kind: "many", rows };
  return { kind: "none" };
}
