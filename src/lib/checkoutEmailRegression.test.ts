import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { z } from "zod";
import { verifiedRecipient, resolveInvoiceDelivery } from "../../supabase/functions/_shared/securityPolicy";
import * as paymentAttempts from "../../supabase/functions/_shared/paymentAttempts";
import { computeQuickResultFromSession, quickResultContinuationUrl } from "../../supabase/functions/_shared/quickResult";

type Handler = (request: Request) => Promise<Response>;
function loadHandler(path: string, mocks: Record<string, unknown>) {
  let handler: Handler | undefined;
  const source = readFileSync(path, "utf8").replace(/^import .*;\r?\n/gm, "");
  const compiled = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
  runInNewContext(compiled, {
    Request, Response, console, z, corsHeaders: {}, crypto, Date, ...paymentAttempts,
    serve: (fn: Handler) => { handler = fn; },
    Deno: { serve: (fn: Handler) => { handler = fn; }, env: { get: () => "test-only" } },
    ...mocks,
  });
  if (!handler) throw new Error("Handler missing");
  return handler;
}

function query(data: unknown) {
  const chain = {
    select: () => chain, eq: () => chain, update: () => chain, insert: () => chain, is: async () => ({ data: null, error: null }),
    order: () => chain,
    maybeSingle: async () => ({ data }),
    single: async () => ({ data, error: null }),
    limit: () => Object.assign(Promise.resolve({ data }), { maybeSingle: async () => ({ data }) }),
  };
  return chain;
}

// No earlier payment page; a reservation and its update succeed.
function attemptsTable() {
  const chain: Record<string, unknown> = {
    select: () => chain, eq: () => chain, in: () => chain, order: () => chain, insert: () => chain, update: () => chain,
    limit: async () => ({ data: [], error: null }),
    single: async () => ({ data: { id: "attempt-1" }, error: null }),
    then: (resolve: (v: unknown) => void) => resolve({ data: null, error: null }),
  };
  return chain;
}

const SAMPLE_QUIZ = {
  quick_check: {
    firstName: "דנה", phone: "0501234567", goal: "first", borrowers: "2",
    value: 2_000_000, equity: 600_000, income: 30_000, obligations: 0, balance: 0, currentPayment: 0, yearsLeft: 0,
  },
};
const SAMPLE_RATES = { prime: 6, fixed_not_linked: 5, fixed_linked: 3, variable_5: 5, cpi_annual: 2.5 };

describe("quick-check email authorization", () => {
  const request = () => new Request("https://example.test", {
    method: "POST",
    headers: { Authorization: "Bearer valid-jwt" },
    body: JSON.stringify({ token: "550e8400-e29b-41d4-a716-446655440000" }),
  });
  function setup(session: unknown, consents: unknown[]) {
    const sendEmail = vi.fn().mockResolvedValue({ id: "mock-message" });
    const handler = loadHandler("supabase/functions/send-quick-result/index.ts", {
      createClient: () => ({
        auth: { getUser: async () => ({ data: { user: { id: "u1", email: "client@example.test", email_confirmed_at: "2026-12-06T00:00:00Z" } } }) },
        from: (table: string) => query(table === "quiz_sessions" ? session : table === "market_rates" ? SAMPLE_RATES : consents),
      }),
      sendEmail, wrapClient: (_title: string, body: string) => body, esc: String, SITE_URL: "https://example.test",
      verifiedRecipient, computeQuickResultFromSession, quickResultContinuationUrl,
    });
    return { handler, sendEmail };
  }
  it("allows an estimated inquiry with quick-check consent without completing a full case", async () => {
    const { handler, sendEmail } = setup({ id: "inquiry", user_id: null, quiz_data: SAMPLE_QUIZ, completed: false }, [{ id: "consent" }]);
    expect((await handler(request())).status).toBe(200);
    expect(sendEmail).toHaveBeenCalledTimes(1);
  });
  it("does not send without quick-check consent", async () => {
    const { handler, sendEmail } = setup({ id: "inquiry", user_id: null, quiz_data: SAMPLE_QUIZ, completed: false }, []);
    expect((await handler(request())).status).toBe(403);
    expect(sendEmail).not.toHaveBeenCalled();
  });
  it("does not send for an unknown inquiry", async () => {
    const { handler, sendEmail } = setup(null, [{ id: "consent" }]);
    expect((await handler(request())).status).toBe(403);
    expect(sendEmail).not.toHaveBeenCalled();
  });
});

describe("Cardcom checkout document", () => {
  it("includes the required document data at 3,450 ILS and keeps 1 to 4 installments", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ResponseCode: 0, Url: "https://example.test/checkout", LowProfileId: "mock" })));
    const handler = loadHandler("supabase/functions/cardcom-payment-create/index.ts", {
      adminClient: () => ({
        auth: { admin: { getUserById: async () => ({ data: { user: { email: "client@example.test", email_confirmed_at: "2026-12-06T00:00:00Z" } } }) } },
        from: (table: string) => table === "payment_attempts" ? attemptsTable() : query(table === "cases" ? { user_id: "owner", case_number: "TEST" } : { token: "test-only" }),
      }),
      getCallerId: async () => "owner", canAccessCase: async () => true, fetch: fetchMock,
      verifiedRecipient, resolveInvoiceDelivery,
      Deno: { env: { get: (name: string) => name === "CARDCOM_TERMINAL_NUMBER" ? "1000" : "test-only" } },
    });
    const response = await handler(new Request("https://example.test", { method: "POST", body: JSON.stringify({ caseId: "test-case", origin: "http://localhost:8080", billing: { firstName: "Test", lastName: "Client", invoiceName: "Test Client", email: "client@example.test", phone: "0501234567" } }) }));
    expect(response.status).toBe(200);
    const payload = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(payload.Amount).toBe(3450);
    expect(payload.Document.TypeToCreate).toBe("Auto");
    // Invoice details are collected and validated on our page (93e809a), so Cardcom shows card fields only.
    expect(payload.Document.IsAllowEditDocument).toBe(false);
    expect(payload.Document.Products).toEqual([{ Description: "פתיחת תיק EASY MORTE TEST", Quantity: 1, UnitCost: 3450, TotalLineCost: 3450 }]);
    expect(payload.AdvancedDefinition).toEqual({ MinNumOfPayments: 1, MaxNumOfPayments: 4 });
    expect(payload.Operation).toBe("ChargeOnly");
  });
});