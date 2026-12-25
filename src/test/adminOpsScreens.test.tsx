import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { paymentErrorMessage } from "@/lib/functionErrors";

type Answer = { data?: unknown; error?: unknown; count?: number };
const answers: Record<string, (filters: Record<string, unknown>) => Answer> = {};
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: (table: string) => {
      const filters: Record<string, unknown> = {};
      const chain: Record<string, unknown> = {
        select: () => chain, order: () => chain, limit: () => chain,
        eq: (k: string, v: unknown) => { filters[k] = v; return chain; },
        then: (resolve: (v: Answer) => void) => resolve(answers[table]?.(filters) ?? { data: [], error: null }),
      };
      return chain;
    },
  },
}));
import OpsSnapshot from "@/components/admin/OpsSnapshot";
import ReminderHistory from "@/components/admin/ReminderHistory";

const wrap = (ui: React.ReactNode) =>
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter>{ui}</MemoryRouter></QueryClientProvider>);
const tile = (label: string) => screen.getByText(label, { exact: true }).parentElement!;
const cases = [
  { status: "Draft", intake_complete: false, payment_succeeded: false, sla_due_at: null },
  { status: "WaitingForPayment", intake_complete: true, payment_succeeded: false, sla_due_at: null },
  { id: "a", status: "InAnalysis", intake_complete: true, payment_succeeded: true, sla_due_at: new Date(Date.now() + 5 * 3_600_000).toISOString() },
  { status: "WaitingForDocs", intake_complete: true, payment_succeeded: true, sla_due_at: null },
];

beforeEach(() => { for (const k of Object.keys(answers)) delete answers[k]; });

describe("administrator snapshot screen", () => {
  it("shows the queues, verified income and the value of open cases", async () => {
    answers.case_events = () => ({ data: [{ case_id: "a", payload: { amount: 3450 } }], error: null });
    answers.payment_attempts = (f) => ({ count: f.status === "failed" ? 2 : 0, error: null });
    wrap(<OpsSnapshot cases={cases} />);
    expect(tile("תיקים בטיוטה")).toHaveTextContent("1");
    expect(tile("ממתינים לתשלום")).toHaveTextContent("1");
    expect(tile("ממתינים למסמכים")).toHaveTextContent("1");
    expect(tile("שולמו ומוכנים לטיפול")).toHaveTextContent("1");
    expect(tile("מתקרבים לחריגה")).toHaveTextContent("1");
    expect(tile("פוטנציאל מתיקים פתוחים")).toHaveTextContent("₪6,900");
    expect(await screen.findByText("₪3,450", { exact: true })).toBeInTheDocument();
    expect(await screen.findByText("1 תשלומי כרטיס מאומתים")).toBeInTheDocument();
    // the paid case without a verified card payment or a reference is listed for checking, not counted as income
    expect(await screen.findByText("חריגות הדורשות בדיקה (1)")).toBeInTheDocument();
    expect(screen.getByText(/סומן כשולם בלי תשלום כרטיס מאומת ובלי אסמכתה/)).toBeInTheDocument();
    expect(tile("תשלומים שנכשלו")).toHaveTextContent("2");
  });
  it("says failed payments are not available yet instead of showing zero", async () => {
    answers.payment_attempts = () => ({ error: { code: "PGRST205" } });
    wrap(<OpsSnapshot cases={[]} />);
    expect(await screen.findByText("יוצג לאחר הפעלת השינוי במסד")).toBeInTheDocument();
    expect(tile("תשלומים שנכשלו")).toHaveTextContent("לא זמין");
  });
  it("warns about a second charge", async () => {
    answers.payment_attempts = (f) => ({ count: f.status === "duplicate" ? 1 : 0, error: null });
    wrap(<OpsSnapshot cases={[]} />);
    expect(await screen.findByRole("alert")).toHaveTextContent("זוהו 1 חיובים נוספים");
  });
});

describe("administrator snapshot: external payments and exceptions", () => {
  it("counts an external payment recorded with a reference as income and shows a manually paid case as an exception", async () => {
    answers.audit_log = () => ({ data: [
      { case_id: "ext", metadata: { method: "bank_transfer", reference: "TR-99812", amount: 3450 } },
      { case_id: "old", metadata: { method: "test" } },
    ], error: null });
    wrap(<OpsSnapshot cases={[
      { id: "ext", case_number: "CASE-2001", status: "WaitingForDocs", intake_complete: true, payment_succeeded: true, sla_due_at: null },
      { id: "old", case_number: "CASE-1011", status: "PaymentSucceeded", intake_complete: true, payment_succeeded: true, sla_due_at: "2026-10-17T05:35:58Z" },
    ]} />);
    expect(await screen.findByText("0 תשלומי כרטיס מאומתים, 1 תשלומים חיצוניים באסמכתה")).toBeInTheDocument();
    expect(tile("הכנסות שהתקבלו בפועל")).toHaveTextContent("₪3,450");
    expect(await screen.findByText("חריגות הדורשות בדיקה (1)")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "CASE-1011" })).toHaveAttribute("href", "/admin/cases/old");
    expect(screen.queryByRole("link", { name: "CASE-2001" })).toBeNull();
    // an old window that started without documents is an exception, not a missed deadline
    expect(tile("חרגו מהיעד")).toHaveTextContent("0");
  });
});

describe("reminder history screen", () => {
  it("lists each reminder with its outcome and a link to the case", async () => {
    answers.case_reminders = () => ({ data: [
      { id: "r1", case_id: "c1", kind: "payment_24h", status: "sent", created_at: "2026-12-20T10:00:00Z", sent_at: "2026-12-20T10:00:05Z" },
      { id: "r2", case_id: "c1", kind: "payment_72h", status: "failed", created_at: "2026-12-22T10:00:00Z", sent_at: null },
    ], error: null });
    wrap(<ReminderHistory caseNumbers={{ c1: "CASE-2001" }} />);
    expect(await screen.findByText("תזכורת תשלום, אחרי 24 שעות")).toBeInTheDocument();
    expect(screen.getByText(/השליחה נכשלה/)).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "CASE-2001" })[0]).toHaveAttribute("href", "/admin/cases/c1");
  });
  it("shows an empty state for a case without reminders", async () => {
    wrap(<ReminderHistory caseId="c1" />);
    expect(await screen.findByText("לא נשלחו תזכורות בתיק הזה")).toBeInTheDocument();
  });
  it("explains that reminders are not active before the database change", async () => {
    answers.case_reminders = () => ({ error: { code: "PGRST205" } });
    wrap(<ReminderHistory />);
    expect(await screen.findByRole("alert")).toHaveTextContent("לא נשלחות תזכורות תשלום");
  });
});

describe("payment page messages", () => {
  it("explains a refused second payment form", () => {
    expect(paymentErrorMessage({ status: 409, code: "payment_in_progress" })).toContain("כדי למנוע חיוב כפול");
  });
});
