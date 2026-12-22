import { requiredDocTypesFor } from "@/types/intake";

/** Where /intake, the dashboard, and a login return should send an existing customer. */

export type OpenCaseRow = {
  id: string;
  case_type: string | null;
  status: string | null;
  intake_complete: boolean | null;
  payment_succeeded: boolean | null;
  goal: string | null;
  intake_data?: unknown;
  updated_at?: string | null;
  created_at?: string | null;
  current_step?: number | null;
};

export type IntakeRoute =
  | { kind: "resume"; caseId: string; caseType: "new" | "refi"; goal: string | null; stepKey?: string }
  | { kind: "payment"; caseId: string }
  | { kind: "dashboard"; caseId: string }
  | { kind: "create" };

const META_KEYS = new Set(["quick_check", "quiz_answers", "balance_check"]);

/** How much of a case was actually filled. Snapshots copied from a check do not count. */
export function intakeDataScore(data: unknown): number {
  const walk = (value: unknown, key?: string): number => {
    if (key && META_KEYS.has(key)) return 0;
    if (value == null || value === "") return 0;
    if (typeof value === "number") return Number.isFinite(value) ? 1 : 0;
    if (typeof value === "boolean" || typeof value === "string") return 1;
    if (Array.isArray(value)) return value.reduce<number>((sum, item) => sum + walk(item), 0);
    if (typeof value === "object") {
      return Object.entries(value).reduce((sum, [childKey, child]) => sum + walk(child, childKey), 0);
    }
    return 0;
  };
  return walk(data);
}

export function requiredDocTypes(caseType: string | null, intakeData?: unknown): string[] {
  return requiredDocTypesFor(caseType, intakeData);
}

/** A required file the customer can still upload before paying: not stored, and not marked for later. */
export function hasUploadableMissingDocs(row: OpenCaseRow, uploadedTypes: Iterable<string>): boolean {
  const uploaded = new Set(uploadedTypes);
  const deferred = new Set<string>(
    Array.isArray((row.intake_data as { deferred_docs?: unknown } | null)?.deferred_docs)
      ? ((row.intake_data as { deferred_docs: string[] }).deferred_docs)
      : [],
  );
  return requiredDocTypes(row.case_type, row.intake_data).some((type) => !uploaded.has(type) && !deferred.has(type));
}

const timeOf = (row: OpenCaseRow) => Date.parse(row.updated_at || row.created_at || "") || 0;

const isWaiting = (row: OpenCaseRow) =>
  !row.payment_succeeded && (row.status === "WaitingForPayment" || !!row.intake_complete);

const isDraft = (row: OpenCaseRow) =>
  !row.payment_succeeded && row.status === "Draft" && !row.intake_complete;

function resume(row: OpenCaseRow, stepKey?: string): IntakeRoute {
  return {
    kind: "resume",
    caseId: row.id,
    caseType: row.case_type === "refi" ? "refi" : "new",
    goal: row.goal,
    stepKey,
  };
}

/**
 * Waiting or submitted cases come before drafts, so an empty leftover draft cannot hide a case
 * that is ready to pay. Missing required documents (not promised for later) open the documents
 * step instead of payment. Drafts break ties by how much was filled, then by the latest edit.
 */
export function chooseOpenCase(rows: OpenCaseRow[], uploadedByCase: Record<string, string[]> = {}): IntakeRoute {
  const present = rows.filter((row) => row.id);
  const needsDocuments = (row: OpenCaseRow) =>
    (!!row.payment_succeeded || isWaiting(row)) && hasUploadableMissingDocs(row, uploadedByCase[row.id] || []);

  const documentCases = present.filter(needsDocuments).sort((a, b) => timeOf(b) - timeOf(a));
  if (documentCases[0]) return resume(documentCases[0], "documents");

  const waiting = present.filter(isWaiting).sort((a, b) => timeOf(b) - timeOf(a));
  if (waiting[0]) return { kind: "payment", caseId: waiting[0].id };

  // Payment completes the intake entry, not access to the personal area.
  // Keep paid cases accessible for status and offers, even after all files are uploaded.
  const paid = present.filter((row) => row.payment_succeeded).sort((a, b) => timeOf(b) - timeOf(a));
  if (paid[0]) return { kind: "dashboard", caseId: paid[0].id };

  const drafts = present.filter(isDraft).sort((a, b) => intakeDataScore(b.intake_data) - intakeDataScore(a.intake_data) || timeOf(b) - timeOf(a));
  if (drafts[0]) return resume(drafts[0]);

  return { kind: "create" };
}

export function routeOpenCase(row: OpenCaseRow | null | undefined): IntakeRoute {
  return chooseOpenCase(row ? [row] : []);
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

export function intakeResumePath(route: Extract<IntakeRoute, { kind: "resume" }>): string {
  const params = new URLSearchParams({ caseId: route.caseId });
  if (route.stepKey) params.set("step", route.stepKey);
  return `/intake?${params.toString()}`;
}
