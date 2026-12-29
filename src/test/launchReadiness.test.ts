import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import {
  beforeNewPage, afterProviderAnswer, reservedId, isMissingSchema, RESERVATION_SECONDS, PAYMENT_AMOUNT, livePage, PAGE_CAN_CHARGE_HOURS } from "../../supabase/functions/_shared/paymentAttempts";
import {
  duePaymentReminder, remindersStopped, canRetryReminder, reminderEmail, REMINDER_MAX_HOURS, paymentRemindersSwitchedOn,
} from "../../supabase/functions/_shared/paymentReminders";
import { opsSnapshot, verifiedRevenue, externalPayments, paymentExceptions, EXCEPTION_EARLY_CLOCK, EXCEPTION_NO_PROOF, CASE_PRICE } from "@/lib/adminOps";
import { newPasswordError, recoveryLinkFailed, isRecoveryLink, RESET_REQUESTED_MESSAGE } from "@/lib/passwordReset";

const NOW = Date.parse("2026-12-24T12:00:00Z");
const hoursAgo = (h: number) => new Date(NOW - h * 3_600_000).toISOString();

describe("double-charge protection", () => {
  it("opens a page when the case has no open payment page", () => {
    expect(beforeNewPage(null, NOW)).toEqual({ action: "open_new" });
  });
  it("refuses a second request while another one is still creating a page (double click, refresh, second tab)", () => {
    const previous = { low_profile_id: reservedId("a"), created_at: new Date(NOW - 5_000).toISOString() };
    expect(beforeNewPage(previous, NOW)).toEqual({ action: "refuse", error: "payment_in_progress", status: 409 });
  });
  it("releases a reservation that never became a page", () => {
    const previous = { low_profile_id: reservedId("a"), created_at: new Date(NOW - (RESERVATION_SECONDS + 1) * 1000).toISOString() };
    expect(beforeNewPage(previous, NOW)).toEqual({ action: "close_then_open", closeAs: "failed", failureCode: "abandoned" });
  });
  it("asks Cardcom about an earlier real page before opening another", () => {
    expect(beforeNewPage({ low_profile_id: "lp-1", created_at: hoursAgo(1) }, NOW)).toEqual({ action: "ask_provider" });
  });
  it("never opens a page when the earlier one was charged or its state is unclear", () => {
    const page = { id: "a", low_profile_id: "lp-1", status: "open", created_at: hoursAgo(1), page_url: "https://secure.cardcom.solutions/EA/LPC6/x" };
    expect(afterProviderAnswer("approved", page, NOW)).toMatchObject({ action: "refuse", error: "payment_pending_verification" });
    expect(afterProviderAnswer("unknown", page, NOW)).toMatchObject({ action: "refuse", error: "payment_status_unknown", status: 503 });
    // an old page with an unclear answer is still not replaced
    expect(afterProviderAnswer("unknown", { ...page, created_at: hoursAgo(100) }, NOW)).toMatchObject({ action: "refuse" });
  });
  it("hands out the same unpaid page again while it can still take a charge, and opens a new one only after it expired", () => {
    const page = { id: "a", low_profile_id: "lp-1", status: "open", created_at: hoursAgo(1), page_url: "https://secure.cardcom.solutions/EA/LPC6/x" };
    expect(afterProviderAnswer("not_paid", page, NOW)).toEqual({ action: "reuse", url: page.page_url, lowProfileId: "lp-1" });
    expect(afterProviderAnswer("not_paid", { ...page, created_at: hoursAgo(PAGE_CAN_CHARGE_HOURS - 0.1) }, NOW)).toMatchObject({ action: "reuse" });
    expect(afterProviderAnswer("not_paid", { ...page, created_at: hoursAgo(PAGE_CAN_CHARGE_HOURS) }, NOW)).toEqual({ action: "close_then_open", closeAs: "closed", failureCode: "expired" });
    // no address on record, a foreign address or an unreadable date: no page of any kind
    expect(afterProviderAnswer("not_paid", { ...page, page_url: null }, NOW)).toMatchObject({ action: "refuse", error: "payment_page_open", status: 409 });
    expect(afterProviderAnswer("not_paid", { ...page, page_url: "https://evil.test/pay" }, NOW)).toMatchObject({ action: "refuse", error: "payment_page_open" });
    expect(afterProviderAnswer("not_paid", { ...page, created_at: "" }, NOW)).toMatchObject({ action: "reuse" });
    expect(PAGE_CAN_CHARGE_HOURS).toBeGreaterThanOrEqual(24);
  });
  it("treats a declined or closed page as live until it expires, and ignores pages that never reached the client or were released", () => {
    const row = (over: Record<string, unknown>) => ({ id: "x", low_profile_id: "lp", status: "open", created_at: hoursAgo(2), ...over });
    expect(livePage([], NOW)).toBeNull();
    expect(livePage([row({ status: "failed", failure_code: "declined" })], NOW)).toMatchObject({ low_profile_id: "lp" });
    expect(livePage([row({ status: "closed" })], NOW)).not.toBeNull();
    expect(livePage([row({ status: "failed", failure_code: "declined", created_at: hoursAgo(30) })], NOW)).toBeNull();
    expect(livePage([row({ status: "open", created_at: hoursAgo(300) })], NOW)).not.toBeNull();
    for (const code of ["create_failed", "abandoned", "expired", "admin_released"]) expect(livePage([row({ status: "closed", failure_code: code })], NOW)).toBeNull();
    expect(livePage([row({ low_profile_id: reservedId("r") })], NOW)).toBeNull();
    expect(livePage([row({ id: "old", created_at: hoursAgo(5), status: "failed" }), row({ id: "new", created_at: hoursAgo(1) })], NOW)).toMatchObject({ id: "new" });
  });
  it("charges the fixed price and treats a missing table as not yet enabled", () => {
    expect(PAYMENT_AMOUNT).toBe(3450);
    expect(isMissingSchema({ code: "PGRST205" })).toBe(true);
    expect(isMissingSchema({ code: "23505" })).toBe(false);
  });
  it("marks a case paid only on the server, after Cardcom confirmed the charge", () => {
    const notify = readFileSync("supabase/functions/cardcom-notify/index.ts", "utf8");
    expect(notify.indexOf("GetLpResult")).toBeGreaterThan(-1);
    expect(notify.indexOf("GetLpResult")).toBeLessThan(notify.indexOf("payment_succeeded: true"));
    const browser = readFileSync("src/pages/dashboard/DashboardPayment.tsx", "utf8");
    expect(browser).not.toMatch(/payment_succeeded:\s*true/);
  });
});

describe("payment reminders", () => {
  it("stay off unless the owner sets PAYMENT_REMINDERS_ENABLED to exactly true", () => {
    for (const v of [undefined, null, "", "false", "1", "yes", "TRUE", " true"]) expect(paymentRemindersSwitchedOn(v)).toBe(false);
    expect(paymentRemindersSwitchedOn("true")).toBe(true);
  });
  it("the scheduled job checks the switch before reading any unpaid case", () => {
    const src = readFileSync("supabase/functions/send-reminders/index.ts", "utf8");
    const body = src.slice(src.indexOf("async function paymentReminders"));
    const gate = body.indexOf('paymentRemindersSwitchedOn(Deno.env.get("PAYMENT_REMINDERS_ENABLED"))');
    expect(gate).toBeGreaterThan(0);
    expect(gate).toBeLessThan(body.indexOf('.from("cases")'));
  });
  it("sends nothing before 24 hours", () => {
    expect(duePaymentReminder(hoursAgo(23), NOW, []).send).toBeNull();
  });
  it("sends after 24 hours, 72 hours and 7 days", () => {
    expect(duePaymentReminder(hoursAgo(25), NOW, []).send).toBe("payment_24h");
    expect(duePaymentReminder(hoursAgo(73), NOW, ["payment_24h"]).send).toBe("payment_72h");
    expect(duePaymentReminder(hoursAgo(169), NOW, ["payment_24h", "payment_72h"]).send).toBe("payment_7d");
  });
  it("never sends the same reminder twice", () => {
    expect(duePaymentReminder(hoursAgo(30), NOW, ["payment_24h"]).send).toBeNull();
    expect(duePaymentReminder(hoursAgo(200), NOW, ["payment_24h", "payment_72h", "payment_7d"]).send).toBeNull();
  });
  it("sends one reminder per run and records the missed earlier ones as skipped", () => {
    expect(duePaymentReminder(hoursAgo(100), NOW, [])).toEqual({ send: "payment_72h", skip: ["payment_24h"] });
    expect(duePaymentReminder(hoursAgo(100), NOW, ["payment_72h"]).send).toBeNull();
  });
  it("sends nothing for a case without a submission time or long after it", () => {
    expect(duePaymentReminder(null, NOW, []).send).toBeNull();
    expect(duePaymentReminder(hoursAgo(REMINDER_MAX_HOURS + 1), NOW, []).send).toBeNull();
  });
  it("stops after payment, closing, cancellation or an opt-out", () => {
    const c = { intake_complete: true, payment_succeeded: false, status: "WaitingForPayment", intake_completed_at: hoursAgo(30) };
    expect(remindersStopped(c, false, false)).toBe(false);
    expect(remindersStopped({ ...c, payment_succeeded: true }, false, false)).toBe(true);
    expect(remindersStopped({ ...c, status: "ClosedLost" }, false, false)).toBe(true);
    expect(remindersStopped(c, true, false)).toBe(true);
    expect(remindersStopped(c, false, true)).toBe(true);
    // a case submitted before reminders were enabled has no submission time and is never reminded
    expect(remindersStopped({ ...c, intake_completed_at: null }, false, false)).toBe(true);
  });
  it("retries a failed send a limited number of times", () => {
    expect(canRetryReminder("failed", 1)).toBe(true);
    expect(canRetryReminder("failed", 3)).toBe(false);
    expect(canRetryReminder("sent", 1)).toBe(false);
  });
  it("links straight to the case's payment step, offers a way to stop, and claims no urgency", () => {
    const stop = "11111111-1111-4111-8111-111111111111";
    for (const kind of ["payment_24h", "payment_72h", "payment_7d"] as const) {
      const mail = reminderEmail(kind, "דנה", "CASE-2001", "case-id-1", stop);
      expect(mail.ctaUrl).toBe("https://www.easymorte.co.il/dashboard/payment?caseId=case-id-1");
      expect(mail.body).toContain(`/reminders/stop?t=${stop}`);
      expect(mail.body).toContain("3,450 ₪");
      expect(mail.subject + mail.body).not.toMatch(/עומד לפוג|הזדמנות אחרונה|רק היום|מבצע|הנחה/);
    }
  });
  it("the simulated WhatsApp job reads nothing and sends nothing", () => {
    const nudges = readFileSync("supabase/functions/send-nudges/index.ts", "utf8");
    expect(nudges).not.toMatch(/fetch\(|createClient|nudge_log|N8N/);
    expect(nudges).toContain("disabled: true");
  });
});

describe("administrator snapshot", () => {
  const c = (status: string, intake: boolean, paid: boolean, dueInHours: number | null = null) => ({
    status, intake_complete: intake, payment_succeeded: paid,
    sla_due_at: dueInHours === null ? null : new Date(NOW + dueInHours * 3_600_000).toISOString(),
  });
  it("counts each queue and values only unpaid open cases", () => {
    const snap = opsSnapshot([
      c("Draft", false, false), c("Draft", false, false),
      c("WaitingForPayment", true, false),
      c("WaitingForDocs", true, true),
      c("InAnalysis", true, true, 50), c("InAnalysis", true, true, 10), c("InAnalysis", true, true, -2),
      c("ReportGenerated", true, true, -100),
      c("ClosedLost", true, false),
    ], NOW);
    expect(snap).toMatchObject({ drafts: 2, waitingPayment: 1, waitingDocs: 1, readyForReview: 3, slaAtRisk: 1, slaOverdue: 1, paidCases: 5 });
    expect(snap.potentialRevenue).toBe(3 * CASE_PRICE);
  });
  it("counts received income only from verified payment records, once per case", () => {
    expect(verifiedRevenue([
      { case_id: "a", payload: { amount: 3450 } }, { case_id: "a", payload: { amount: 3450 } },
      { case_id: "b", payload: { amount: 3450 } }, { case_id: "c", payload: {} },
    ])).toEqual({ total: 6900, cases: 2 });
    expect(verifiedRevenue([])).toEqual({ total: 0, cases: 0 });
  });
});

describe("password recovery", () => {
  it("requires a long enough password, typed twice", () => {
    expect(newPasswordError("short", "short")).toMatch(/8/);
    expect(newPasswordError("long-enough-1", "long-enough-2")).toBe("שתי הסיסמאות אינן זהות");
    expect(newPasswordError("long-enough-1", "long-enough-1")).toBeNull();
  });
  it("recognises a recovery link and a rejected one", () => {
    expect(isRecoveryLink("#access_token=x&type=recovery", "")).toBe(true);
    expect(isRecoveryLink("", "?code=abc")).toBe(true);
    expect(isRecoveryLink("", "")).toBe(false);
    expect(recoveryLinkFailed("#error=access_denied&error_code=otp_expired", "")).toBe(true);
    expect(recoveryLinkFailed("#access_token=x&type=recovery", "")).toBe(false);
  });
  it("answers every request the same way, so accounts cannot be probed", () => {
    expect(RESET_REQUESTED_MESSAGE).toContain("אם הכתובת רשומה");
  });
});

describe("pending database change", () => {
  const sql = readFileSync("supabase/migrations/20261224120000_launch_payments_reminders_sla.sql", "utf8");
  it("creates the missing tables with row-level security and grants", () => {
    for (const table of ["payment_attempts", "quick_result_requests", "balance_report_analyses", "case_reminders", "reminder_optouts"]) {
      expect(sql).toContain(`CREATE TABLE IF NOT EXISTS public.${table}`);
      expect(sql).toContain(`ALTER TABLE public.${table} ENABLE ROW LEVEL SECURITY`);
      expect(sql).toContain(`GRANT ALL ON public.${table} TO service_role`);
      expect(sql).toContain(`REVOKE ALL ON public.${table} FROM anon, authenticated`);
    }
  });
  it("allows one open payment page per case and one reminder of each kind per case", () => {
    expect(sql).toMatch(/UNIQUE INDEX IF NOT EXISTS payment_attempts_one_open_uidx[\s\S]*WHERE status = 'open'/);
    expect(sql).toContain("UNIQUE (case_id, kind)");
  });
  it("never deletes or rewrites existing rows", () => {
    expect(sql).not.toMatch(/\b(DELETE FROM|TRUNCATE|DROP TABLE|DROP COLUMN|UPDATE public\.cases SET (?!updated_at))/);
  });
});

describe("closing round before launch", () => {
  const sql = readFileSync("supabase/migrations/20261224120000_launch_payments_reminders_sla.sql", "utf8");
  it("a document passed to expert review does not start the 72-hour window", () => {
    const fn = sql.slice(sql.lastIndexOf("FUNCTION public.required_mortgage_docs_ready(_case_id uuid, _case_type"));
    const body = fn.slice(0, fn.indexOf("$$;"));
    expect(body).toContain("= 'verified'");
    expect(body).not.toContain("review");
  });
  it("an external payment needs an administrator, a reference and an amount, is audited, and never re-marks a paid case", () => {
    const fn = sql.slice(sql.indexOf("FUNCTION public.admin_mark_payment(_case_id uuid, _method text, _reference text, _amount numeric)"));
    const body = fn.slice(0, fn.indexOf("$$;"));
    expect(body).toContain("IF NOT public.is_admin()");
    expect(body).toContain("RAISE EXCEPTION 'reference required'");
    expect(body).toContain("RAISE EXCEPTION 'invalid amount'");
    expect(body).toContain("AND payment_succeeded = false");
    expect(body).toMatch(/log_audit\('admin_payment_marked'[\s\S]*'reference', _ref, 'amount', _amount/);
    expect(body).not.toContain("'test'");
    // the earlier form without a reference is closed
    const old = sql.slice(sql.indexOf("FUNCTION public.admin_mark_payment(_case_id uuid, _method text)\n"));
    expect(old.slice(0, old.indexOf("$$;"))).not.toContain("UPDATE");
  });
  it("the migration changes no existing case and schedules nothing", () => {
    expect(sql).not.toMatch(/^(UPDATE|DELETE FROM|INSERT INTO)\s+public\.cases/m);
    expect(sql).not.toMatch(/cron\.schedule/);
  });
  it("reads only recorded external payments that carry a reference and an amount", () => {
    const ext = externalPayments([
      { case_id: "a", metadata: { method: "bank_transfer", reference: "TR-1", amount: 3450 } },
      { case_id: "b", metadata: { method: "test" } },
      { case_id: "c", metadata: { method: "cash", reference: "  ", amount: 3450 } },
      { case_id: null, metadata: { method: "cash", reference: "R-22", amount: 3450 } },
    ]);
    expect([...ext.keys()]).toEqual(["a"]);
  });
  it("lists a paid case without proof of payment, or with an early window, as an exception", () => {
    const paid = { intake_complete: true, payment_succeeded: true };
    const cases = [
      { id: "card", status: "InAnalysis", sla_due_at: new Date(NOW + 3_600_000).toISOString(), ...paid },
      { id: "ext", status: "WaitingForDocs", sla_due_at: null, ...paid },
      { id: "old", status: "PaymentSucceeded", sla_due_at: new Date(NOW - 3_600_000).toISOString(), ...paid },
      { id: "unpaid", status: "WaitingForPayment", sla_due_at: null, intake_complete: true, payment_succeeded: false },
    ];
    const list = paymentExceptions(cases, { cardPaid: new Set(["card"]), external: new Map([["ext", {}]]) });
    expect(list).toEqual([{ id: "old", case_number: undefined, reasons: [EXCEPTION_NO_PROOF, EXCEPTION_EARLY_CLOCK] }]);
    // payment records unavailable: proof is not judged, the early window is still reported
    expect(paymentExceptions(cases, null).map((e) => e.reasons)).toEqual([[EXCEPTION_EARLY_CLOCK]]);
    expect(opsSnapshot(cases, NOW)).toMatchObject({ slaOverdue: 0, slaAtRisk: 1 });
  });
  it("an administrator releases a stuck payment page only with a note, never for a paid case, and it is audited", () => {
    const fn = sql.slice(sql.indexOf("FUNCTION public.admin_release_payment_page(_case_id uuid, _note text)"));
    const body = fn.slice(0, fn.indexOf("$$;"));
    expect(body).toContain("IF NOT public.is_admin()");
    expect(body).toContain("RAISE EXCEPTION 'note required'");
    expect(body).toContain("RAISE EXCEPTION 'case already paid'");
    expect(body).toContain("failure_code = 'admin_released'");
    expect(body).toContain("log_audit('payment_page_released'");
    expect(readFileSync("drizzle/manual/launch_rollback.sql", "utf8")).toContain("DROP FUNCTION IF EXISTS public.admin_release_payment_page(uuid, text);");
  });
});
