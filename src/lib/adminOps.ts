// The administrator's operational snapshot: which cases wait for what, and what they are worth.
// Pure: the dashboard passes the cases it already loaded, and tests pass fixtures.

export const CASE_PRICE = 3450;
/** A case whose 72-hour window ends within this many hours is shown as close to the deadline. */
export const SLA_WARNING_HOURS = 24;

export type OpsCase = {
  id?: string;
  case_number?: string;
  status: string;
  intake_complete: boolean;
  payment_succeeded: boolean;
  sla_due_at: string | null;
};

const CLOSED = new Set(["ClosedWon", "ClosedLost"]);
/** Paid, but the review has not started: documents or answers are still missing. */
const PAID_NOT_READY = new Set(["Draft", "WaitingForPayment", "PaymentSucceeded", "WaitingForDocs"]);
/** The review was promised and its result has not been delivered yet. */
const REVIEW_PENDING = new Set(["PaymentSucceeded", "WaitingForDocs", "InAnalysis"]);

/**
 * The 72-hour window was started by the earlier rule (payment alone), before the required documents
 * were approved. Under the current rule a started window always moves the case to InAnalysis.
 */
const clockStartedEarly = (c: OpsCase) => c.payment_succeeded && !!c.sla_due_at && PAID_NOT_READY.has(c.status);

export function opsSnapshot(cases: readonly OpsCase[], now: number) {
  const open = cases.filter((c) => !CLOSED.has(c.status));
  const unpaid = open.filter((c) => !c.payment_succeeded);
  const drafts = unpaid.filter((c) => !c.intake_complete).length;
  const waitingPayment = unpaid.filter((c) => c.intake_complete).length;
  const waitingDocs = open.filter((c) => c.payment_succeeded && PAID_NOT_READY.has(c.status)).length;
  const readyForReview = open.filter((c) => c.payment_succeeded && c.status === "InAnalysis").length;
  const dueIn = (c: OpsCase) => (c.sla_due_at ? (new Date(c.sla_due_at).getTime() - now) / 3_600_000 : null);
  // A window that started early is shown as an exception to check, not as a missed deadline.
  const pending = open.filter((c) => c.payment_succeeded && REVIEW_PENDING.has(c.status) && !clockStartedEarly(c));
  const slaOverdue = pending.filter((c) => { const h = dueIn(c); return h !== null && h < 0; }).length;
  const slaAtRisk = pending.filter((c) => { const h = dueIn(c); return h !== null && h >= 0 && h <= SLA_WARNING_HOURS; }).length;
  return {
    drafts, waitingPayment, waitingDocs, readyForReview, slaAtRisk, slaOverdue,
    paidCases: cases.filter((c) => c.payment_succeeded).length,
    /** Every open unpaid case at the list price. An estimate, not a forecast. */
    potentialRevenue: unpaid.length * CASE_PRICE,
  };
}

/** Sums verified card payments. A case counts once, also if its event was recorded twice. */
export function verifiedRevenue(events: ReadonlyArray<{ case_id: string; payload: unknown }>) {
  const byCase = new Map<string, number>();
  for (const e of events) {
    const amount = Number((e.payload as { amount?: unknown } | null)?.amount);
    if (Number.isFinite(amount) && amount > 0 && !byCase.has(e.case_id)) byCase.set(e.case_id, amount);
  }
  return { total: [...byCase.values()].reduce((a, b) => a + b, 0), cases: byCase.size };
}

export type ExternalPayment = { method: string; reference: string; amount: number };

/** Payments an administrator recorded with a reference and an amount (audit log), by case. */
export function externalPayments(marks: ReadonlyArray<{ case_id: string | null; metadata: unknown }>) {
  const byCase = new Map<string, ExternalPayment>();
  for (const m of marks) {
    const meta = (m.metadata ?? {}) as { method?: unknown; reference?: unknown; amount?: unknown };
    const reference = typeof meta.reference === "string" ? meta.reference.trim() : "";
    const amount = Number(meta.amount);
    if (!m.case_id || reference.length < 3 || !Number.isFinite(amount) || amount <= 0) continue;
    byCase.set(m.case_id, { method: String(meta.method ?? ""), reference, amount });
  }
  return byCase;
}

export const EXCEPTION_NO_PROOF = "סומן כשולם בלי תשלום כרטיס מאומת ובלי אסמכתה לתשלום חיצוני";
export const EXCEPTION_EARLY_CLOCK = "72 השעות התחילו לפני שמסמכי החובה אושרו";

/**
 * Paid cases the administrator has to look at: no proof of payment on record, or a 72-hour window
 * that started before the documents were approved. The list only reports; it changes nothing.
 */
export function paymentExceptions(
  cases: readonly OpsCase[],
  /** null: the payment records could not be read, so proof of payment is not judged. */
  proof: { cardPaid: ReadonlySet<string>; external: ReadonlyMap<string, unknown> } | null,
) {
  const list: Array<{ id?: string; case_number?: string; reasons: string[] }> = [];
  for (const c of cases) {
    if (!c.payment_succeeded) continue;
    const reasons: string[] = [];
    if (proof && !(c.id && (proof.cardPaid.has(c.id) || proof.external.has(c.id)))) reasons.push(EXCEPTION_NO_PROOF);
    if (clockStartedEarly(c)) reasons.push(EXCEPTION_EARLY_CLOCK);
    if (reasons.length) list.push({ id: c.id, case_number: c.case_number, reasons });
  }
  return list;
}

export const shekels = (n: number) => `₪${Math.round(n).toLocaleString("en-US")}`;

export const REMINDER_LABELS: Record<string, string> = {
  payment_24h: "תזכורת תשלום, אחרי 24 שעות",
  payment_72h: "תזכורת תשלום, אחרי 72 שעות",
  payment_7d: "תזכורת תשלום, אחרי 7 ימים",
  admin_ready: "הודעה למנהל: תיק מוכן לטיפול",
};
export const REMINDER_STATUS_LABELS: Record<string, string> = {
  sent: "נשלחה",
  sending: "בשליחה",
  failed: "השליחה נכשלה",
  skipped: "דולגה, נשלחה תזכורת מאוחרת יותר",
};
