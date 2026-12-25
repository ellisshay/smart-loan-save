import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { verifiedRecipient, resolveInvoiceDelivery } from "../../supabase/functions/_shared/securityPolicy";
import * as attempts from "../../supabase/functions/_shared/paymentAttempts";

// Runs the real payment functions against a fake database and a fake Cardcom. No real charge, no email.
type Handler = (request: Request) => Promise<Response>;
type Row = Record<string, unknown>;
const CASE = "550e8400-e29b-41d4-a716-446655440000";

function fakeDb(seed: { case?: Row; attempts?: Row[]; ownerAuth?: { email?: string; email_confirmed_at?: string } | null } = {}) {
  const tables: Record<string, Row[]> = {
    cases: [{ id: CASE, user_id: "owner", case_number: "EM-1", status: "Draft", payment_succeeded: false, ...seed.case }],
    internal_job_tokens: [{ name: "cardcom_notify", token: "test-token" }],
    payment_attempts: seed.attempts ?? [],
    case_events: [],
  };
  const ownerUser = seed.ownerAuth === undefined
    ? { email: "dana@example.test", email_confirmed_at: "2026-12-06T00:00:00Z" }
    : seed.ownerAuth;
  let n = 0;
  const calls: string[] = [];
  const from = (table: string) => {
    const filters: ((r: Row) => boolean)[] = [];
    const read = (r: Row, k: string) => { const [col, key] = k.split("->>"); return key ? (r[col] as Row | undefined)?.[key] : r[col]; };
    let op: "select" | "insert" | "update" = "select";
    let values: Row = {};
    let wantRows = false;
    const rows = () => (tables[table] ||= []).filter((r) => filters.every((f) => f(r)));
    const exec = () => {
      if (op === "insert") {
        // the database allows one open payment page per case (unique index)
        if (table === "payment_attempts" && values.status === "open" && tables[table].some((r) => r.case_id === values.case_id && r.status === "open")) return { data: null, error: { code: "23505" } };
        const row = { id: `${table}-${++n}`, created_at: new Date().toISOString(), ...values }; tables[table].push(row); calls.push(`insert:${table}`); return { data: row, error: null };
      }
      if (op === "update") { const hit = rows(); hit.forEach((r) => Object.assign(r, values)); calls.push(`update:${table}`); return { data: wantRows ? hit.map((r) => ({ id: r.id })) : null, error: null }; }
      const hit = rows();
      return { data: hit, error: null };
    };
    const chain: Record<string, unknown> = {
      select: () => { if (op !== "select") wantRows = true; return chain; },
      insert: (v: Row) => { op = "insert"; values = v; return chain; },
      update: (v: Row) => { op = "update"; values = v; return chain; },
      eq: (k: string, v: unknown) => { filters.push((r) => read(r, k) === v); return chain; },
      in: (k: string, list: unknown[]) => { filters.push((r) => list.includes(read(r, k))); return chain; },
      order: () => chain,
      limit: () => chain,
      single: async () => { const r = exec(); return { data: Array.isArray(r.data) ? r.data[0] ?? null : r.data, error: r.error ?? (Array.isArray(r.data) && !r.data[0] ? { message: "none" } : null) }; },
      maybeSingle: async () => { const r = exec(); return { data: Array.isArray(r.data) ? r.data[0] ?? null : r.data, error: null }; },
      then: (resolve: (v: unknown) => void) => resolve(exec()),
    };
    return chain;
  };
  return {
    db: {
      from,
      auth: { admin: { getUserById: async () => ({ data: { user: ownerUser } }) } },
      functions: { invoke: vi.fn().mockResolvedValue({ error: null }) },
    },
    tables,
    calls,
  };
}

function load(path: string, mocks: Record<string, unknown>): Handler {
  let handler: Handler | undefined;
  const source = readFileSync(path, "utf8").replace(/^import .*;\r?\n/gm, "");
  const compiled = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText;
  runInNewContext(compiled, {
    Request, Response, URL, URLSearchParams, Date, JSON, Promise, crypto, console: { ...console, error: () => {}, log: () => {} }, corsHeaders: {},
    setTimeout: (fn: () => void) => { fn(); return 0; },
    serve: (fn: Handler) => { handler = fn; },
    Deno: { env: { get: (k: string) => ({ CARDCOM_TERMINAL_NUMBER: "1000", CARDCOM_API_NAME: "test-api", SUPABASE_URL: "https://db.test" } as Record<string, string>)[k] ?? "" } },
    ...mocks,
  });
  if (!handler) throw new Error("handler missing");
  return handler;
}

const billing = { firstName: "דנה", lastName: "לוי", invoiceName: "דנה לוי", email: "dana@example.test", phone: "0501234567", taxId: "" };
const createReq = (extra: Row = {}) => new Request("https://fn.test", { method: "POST", body: JSON.stringify({ caseId: CASE, origin: "http://localhost:8080", billing, ...extra }) });
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

function createWith(db: ReturnType<typeof fakeDb>, fetchImpl: (url: string, init: RequestInit) => Promise<Response>) {
  const fetch = vi.fn(fetchImpl);
  return { fetch, handler: load("supabase/functions/cardcom-payment-create/index.ts", {
    adminClient: () => db.db, getCallerId: async () => "owner", canAccessCase: async () => true, fetch,
    verifiedRecipient, resolveInvoiceDelivery, ...attempts,
  }) };
}
const OLD_URL = "https://secure.cardcom.solutions/pay/old";
const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString();
const oldPage = (over: Row = {}): Row => ({ id: "a1", case_id: CASE, low_profile_id: "lp-old", status: "open", created_at: hoursAgo(1), page_url: OLD_URL, ...over });
const notPaid = (u: string) => u.endsWith("/GetLpResult") ? json({ ResponseCode: 0, TranzactionInfo: null }) : lpCreated(u);
const creates = (fetch: { mock: { calls: unknown[][] } }) => fetch.mock.calls.filter(([u]) => String(u).endsWith("/Create")).length;
const lpCreated = (url: string) => url.endsWith("/Create") ? json({ ResponseCode: 0, Url: "https://secure.cardcom.solutions/pay/new", LowProfileId: "lp-new" }) : json({ ResponseCode: 0 });

describe("cardcom-payment-create (#44)", () => {
  it("opens a page with the invoice details collected on our page, card fields only at Cardcom, and records the attempt", async () => {
    const db = fakeDb();
    const { handler, fetch } = createWith(db, async (u) => lpCreated(u));
    const res = await handler(createReq());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ url: "https://secure.cardcom.solutions/pay/new", lowProfileId: "lp-new" });
    const payload = JSON.parse(String(fetch.mock.calls[0][1].body));
    expect(payload).toMatchObject({ Amount: 3450, ISOCoinId: 1, Operation: "ChargeOnly", ReturnValue: CASE, AdvancedDefinition: { MinNumOfPayments: 1, MaxNumOfPayments: 4 } });
    expect(payload.Document).toMatchObject({ TypeToCreate: "Auto", IsAllowEditDocument: false, Name: "דנה לוי", Email: "dana@example.test", Mobile: "0501234567" });
    expect(payload.UIDefinition).toMatchObject({ IsHideCardOwnerName: true, IsHideCardOwnerEmail: true, IsHideCardOwnerPhone: true });
    expect(db.tables.payment_attempts).toEqual([expect.objectContaining({ case_id: CASE, low_profile_id: "lp-new", status: "open" })]);
  });

  it("rejects incomplete invoice details before calling Cardcom", async () => {
    const db = fakeDb();
    const { handler, fetch } = createWith(db, async (u) => lpCreated(u));
    const res = await handler(createReq({ billing: { ...billing, email: "bad" } }));
    expect(res.status).toBe(400);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("never emails a caller-supplied third-party billing address; binds delivery to the owner's confirmed account email", async () => {
    const db = fakeDb();
    const { handler, fetch } = createWith(db, async (u) => lpCreated(u));
    const res = await handler(createReq({ billing: { ...billing, email: "victim@other.test" } }));
    expect(res.status).toBe(200);
    const payload = JSON.parse(String(fetch.mock.calls[0][1].body));
    expect(payload.Document.Email).toBe("dana@example.test");
    expect(payload.Document.IsSendByEmail).toBe(true);
    expect(payload.UIDefinition.CardOwnerEmailValue).toBe("dana@example.test");
  });

  it("disables Cardcom email delivery when the case owner's email is unconfirmed", async () => {
    const db = fakeDb({ ownerAuth: { email: "dana@example.test" } });
    const { handler, fetch } = createWith(db, async (u) => lpCreated(u));
    const res = await handler(createReq());
    expect(res.status).toBe(200);
    const payload = JSON.parse(String(fetch.mock.calls[0][1].body));
    expect(payload.Document.IsSendByEmail).toBe(false);
    expect(payload.Document.Email).toBeUndefined();
  });

  it("an earlier page that was already charged: no new page, the client is told to wait for confirmation", async () => {
    const db = fakeDb({ attempts: [{ id: "a1", case_id: CASE, low_profile_id: "lp-old", status: "open" }] });
    const { handler, fetch } = createWith(db, async (u) => u.endsWith("/GetLpResult") ? json({ ResponseCode: 0, TranzactionInfo: { ResponseCode: 0 } }) : lpCreated(u));
    const res = await handler(createReq());
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe("payment_pending_verification");
    expect(fetch.mock.calls.some(([u]) => String(u).endsWith("/Create"))).toBe(false);
  });

  it("an earlier page whose status cannot be read: no new page, to avoid a double charge", async () => {
    const db = fakeDb({ attempts: [{ id: "a1", case_id: CASE, low_profile_id: "lp-old", status: "open" }] });
    const { handler, fetch } = createWith(db, async (u) => { if (u.endsWith("/GetLpResult")) throw new Error("network"); return lpCreated(u); });
    const res = await handler(createReq());
    expect(res.status).toBe(503);
    expect((await res.json()).error).toBe("payment_status_unknown");
    expect(fetch.mock.calls.some(([u]) => String(u).endsWith("/Create"))).toBe(false);
  });

  it("an unpaid earlier page that can still take a charge is handed out again: no second page exists", async () => {
    const db = fakeDb({ attempts: [oldPage()] });
    const { handler, fetch } = createWith(db, async (u) => notPaid(u));
    const res = await handler(createReq());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ url: OLD_URL, lowProfileId: "lp-old", reused: true });
    expect(creates(fetch)).toBe(0);
    expect(db.tables.payment_attempts.map((a) => [a.low_profile_id, a.status])).toEqual([["lp-old", "open"]]);
  });

  it("repeated requests (refresh, another device, a day of retries) never produce a second page", async () => {
    const db = fakeDb();
    const { handler, fetch } = createWith(db, async (u) => notPaid(u));
    const first = await (await handler(createReq())).json();
    for (let i = 0; i < 5; i++) expect((await (await handler(createReq())).json()).url).toBe(first.url);
    expect(creates(fetch)).toBe(1);
    expect(db.tables.payment_attempts.length).toBe(1);
  });

  it("a declined earlier page is handed out again too, because the card form on it may still be used", async () => {
    const db = fakeDb({ attempts: [oldPage({ status: "failed", failure_code: "declined" })] });
    const { handler, fetch } = createWith(db, async (u) => u.endsWith("/GetLpResult") ? json({ ResponseCode: 0, TranzactionInfo: { ResponseCode: 33 } }) : lpCreated(u));
    expect(await (await handler(createReq())).json()).toMatchObject({ url: OLD_URL, reused: true });
    expect(creates(fetch)).toBe(0);
  });

  it("an earlier page without an address on record: no page at all until an administrator releases it", async () => {
    const db = fakeDb({ attempts: [oldPage({ page_url: null })] });
    const { handler, fetch } = createWith(db, async (u) => notPaid(u));
    const res = await handler(createReq());
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe("payment_page_open");
    expect(creates(fetch)).toBe(0);
  });

  it("an earlier page that is provably expired and was not charged is closed and a new one opens", async () => {
    const db = fakeDb({ attempts: [oldPage({ created_at: hoursAgo(26) })] });
    const { handler, fetch } = createWith(db, async (u) => notPaid(u));
    expect(await (await handler(createReq())).json()).toMatchObject({ lowProfileId: "lp-new" });
    expect(creates(fetch)).toBe(1);
    expect(db.tables.payment_attempts.map((a) => [a.low_profile_id, a.status, a.failure_code])).toEqual([["lp-old", "closed", "expired"], ["lp-new", "open", undefined]]);
  });

  it("an expired earlier page is still checked first: if it was charged, no new page", async () => {
    const db = fakeDb({ attempts: [oldPage({ created_at: hoursAgo(80) })] });
    const { handler, fetch } = createWith(db, async (u) => u.endsWith("/GetLpResult") ? json({ ResponseCode: 0, TranzactionInfo: { ResponseCode: 0 } }) : lpCreated(u));
    expect((await (await handler(createReq())).json()).error).toBe("payment_pending_verification");
    expect(creates(fetch)).toBe(0);
  });

  it("a page released by an administrator no longer blocks: a new page opens", async () => {
    const db = fakeDb({ attempts: [oldPage({ status: "closed", failure_code: "admin_released" })] });
    const { handler, fetch } = createWith(db, async (u) => notPaid(u));
    expect(await (await handler(createReq())).json()).toMatchObject({ lowProfileId: "lp-new" });
    expect(fetch.mock.calls.some(([u]) => String(u).endsWith("/GetLpResult"))).toBe(false);
  });

  it("the record of earlier pages cannot be read: no new page", async () => {
    const db = fakeDb();
    const from = db.db.from;
    db.db.from = ((t: string) => {
      const chain = from(t) as Record<string, unknown>;
      if (t === "payment_attempts") chain.then = (resolve: (v: unknown) => void) => resolve({ data: null, error: { code: "57014" } });
      return chain;
    }) as typeof from;
    const { handler, fetch } = createWith(db, async (u) => lpCreated(u));
    const res = await handler(createReq());
    expect(res.status).toBe(503);
    expect((await res.json()).error).toBe("payment_status_unknown");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("a page that could not be recorded is not handed to the client", async () => {
    const db = fakeDb();
    const { handler } = createWith(db, async (u) => u.endsWith("/Create") ? json({ ResponseCode: 0, Url: "https://secure.cardcom.solutions/pay/new", LowProfileId: "" }) : json({ ResponseCode: 0 }));
    const res = await handler(createReq());
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "payment_status_unknown" });
  });

  it("a second request while a page is being created (double click, refresh, second tab) opens nothing", async () => {
    const db = fakeDb({ attempts: [{ id: "a1", case_id: CASE, low_profile_id: attempts.reservedId("x"), status: "open", created_at: new Date().toISOString() }] });
    const { handler, fetch } = createWith(db, async (u) => lpCreated(u));
    const res = await handler(createReq());
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe("payment_in_progress");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("two requests at the same moment: only one reaches Cardcom", async () => {
    const db = fakeDb();
    const { handler, fetch } = createWith(db, async (u) => lpCreated(u));
    const [a, b] = await Promise.all([handler(createReq()), handler(createReq())]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    expect(fetch.mock.calls.filter(([u]) => String(u).endsWith("/Create")).length).toBe(1);
    expect(db.tables.payment_attempts.filter((r) => r.status === "open").length).toBe(1);
  });

  it("a page Cardcom refused to create is recorded as failed and does not block the next try", async () => {
    const db = fakeDb();
    const { handler } = createWith(db, async () => json({ ResponseCode: 5 }));
    expect((await handler(createReq())).status).toBe(502);
    expect(db.tables.payment_attempts).toEqual([expect.objectContaining({ status: "failed", failure_code: "create_failed" })]);
    const retry = createWith(db, async (u) => lpCreated(u));
    expect((await retry.handler(createReq())).status).toBe(200);
  });

  it("a paid case never gets a new page", async () => {
    const db = fakeDb({ case: { payment_succeeded: true } });
    const { handler, fetch } = createWith(db, async (u) => lpCreated(u));
    expect((await handler(createReq())).status).toBe(409);
    expect(fetch).not.toHaveBeenCalled();
  });
});

const notifyAdminIfReady = vi.fn(async () => "skipped");
const sendEmail = vi.fn(async () => ({}));

function notifyWith(db: ReturnType<typeof fakeDb>, result: Row) {
  const fetch = vi.fn(async () => json(result));
  return { fetch, handler: load("supabase/functions/cardcom-notify/index.ts", {
    adminClient: () => db.db, tokenMatches: async (_a: unknown, _n: string, t: string | null) => t === "test-token", fetch,
    ...attempts, notifyAdminIfReady, sendEmail, wrap: (t: string, b: string) => `${t}${b}`, esc: String, ADMIN_EMAIL: "info@easymorte.co.il", SITE_URL: "https://www.easymorte.co.il",
  }) };
}
const approved = (over: Row = {}) => ({ ResponseCode: 0, ReturnValue: CASE, TranzactionId: 77, TranzactionInfo: { ResponseCode: 0, TerminalNumber: 1000, CoinId: 1, Amount: 3450, Last4CardDigitsString: "4242", ...over } });
const hook = (body: Row = { LowProfileId: "lp-new" }) => new Request("https://fn.test/cardcom-notify?token=test-token", { method: "POST", body: JSON.stringify(body) });

describe("cardcom-notify (#44, with #9)", () => {
  it("marks the case paid only after Cardcom confirms the charge, and closes the attempt", async () => {
    const db = fakeDb({ attempts: [{ id: "a1", case_id: CASE, low_profile_id: "lp-new", status: "open" }] });
    const { handler } = notifyWith(db, approved());
    const res = await handler(hook());
    expect(await res.json()).toMatchObject({ ok: true });
    expect(db.tables.cases[0].payment_succeeded).toBe(true);
    expect(db.tables.payment_attempts[0].status).toBe("paid");
    expect(db.db.functions.invoke).toHaveBeenCalledTimes(1);
  });

  it("a repeated webhook does not pay or email twice", async () => {
    const db = fakeDb();
    const { handler } = notifyWith(db, approved());
    await handler(hook());
    const second = await (await handler(hook())).json();
    expect(second).toMatchObject({ ok: true, already: true });
    expect(db.db.functions.invoke).toHaveBeenCalledTimes(1);
    expect(db.tables.case_events.length).toBe(1);
  });

  it("the same page reported again (Cardcom retry) is not treated as a second charge", async () => {
    sendEmail.mockClear();
    const db = fakeDb({ attempts: [{ id: "a1", case_id: CASE, low_profile_id: "lp-new", status: "open" }] });
    const { handler } = notifyWith(db, approved());
    await handler(hook()); await handler(hook());
    expect(db.tables.payment_attempts[0].status).toBe("paid");
    expect(db.tables.case_events.map((e) => e.event_name)).toEqual(["payment_succeeded"]);
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it("a verified charge from another page of a paid case is recorded and the administrator is alerted once", async () => {
    sendEmail.mockClear();
    const db = fakeDb({ attempts: [
      { id: "a1", case_id: CASE, low_profile_id: "lp-new", status: "open" },
      { id: "a0", case_id: CASE, low_profile_id: "lp-old", status: "closed" },
    ] });
    const { handler } = notifyWith(db, approved());
    await handler(hook());
    await handler(hook({ LowProfileId: "lp-old" }));
    await handler(hook({ LowProfileId: "lp-old" }));
    expect(db.tables.payment_attempts.map((a) => [a.low_profile_id, a.status])).toEqual([["lp-new", "paid"], ["lp-old", "duplicate"]]);
    expect(db.tables.case_events.map((e) => e.event_name)).toEqual(["payment_succeeded", "payment_duplicate"]);
    expect(sendEmail).toHaveBeenCalledTimes(1);
    expect(db.db.functions.invoke).toHaveBeenCalledTimes(1);
  });

  it("payment on the old page after a new payment attempt: the attempt reused that page, so the case is paid once and nothing is duplicated", async () => {
    sendEmail.mockClear();
    const db = fakeDb({ attempts: [oldPage()] });
    const again = createWith(db, async (u) => notPaid(u));
    expect(await (await again.handler(createReq())).json()).toMatchObject({ url: OLD_URL, reused: true });
    const { handler } = notifyWith(db, approved());
    await handler(hook({ LowProfileId: "lp-old" }));
    await handler(hook({ LowProfileId: "lp-old" }));
    expect(db.tables.cases[0].payment_succeeded).toBe(true);
    expect(db.tables.payment_attempts.map((a) => [a.low_profile_id, a.status])).toEqual([["lp-old", "paid"]]);
    expect(db.tables.case_events.map((e) => e.event_name)).toEqual(["payment_succeeded"]);
    expect(sendEmail).not.toHaveBeenCalled();
    // and after the payment no page of any kind is handed out
    expect((await again.handler(createReq())).status).toBe(409);
  });

  it("payment on an expired old page after a new page was opened: it pays the case, and the new page can no longer be opened again", async () => {
    const db = fakeDb({ attempts: [oldPage({ created_at: hoursAgo(26) })] });
    const next = createWith(db, async (u) => notPaid(u));
    expect(await (await next.handler(createReq())).json()).toMatchObject({ lowProfileId: "lp-new" });
    const { handler } = notifyWith(db, approved());
    await handler(hook({ LowProfileId: "lp-old" }));
    expect(db.tables.cases[0].payment_succeeded).toBe(true);
    expect(db.tables.payment_attempts.find((a) => a.low_profile_id === "lp-old")?.status).toBe("paid");
    expect((await (await next.handler(createReq())).json()).error).toBe("already_paid");
  });

  it("payment on the old page after an administrator released it and the new page was already paid: recorded as a second charge, the administrator is alerted once", async () => {
    sendEmail.mockClear();
    const db = fakeDb({ attempts: [oldPage({ status: "closed", failure_code: "admin_released" })] });
    const next = createWith(db, async (u) => notPaid(u));
    await next.handler(createReq());
    const { handler } = notifyWith(db, approved());
    await handler(hook({ LowProfileId: "lp-new" }));
    await handler(hook({ LowProfileId: "lp-old" }));
    await handler(hook({ LowProfileId: "lp-old" }));
    expect(db.tables.payment_attempts.map((a) => [a.low_profile_id, a.status]).sort()).toEqual([["lp-new", "paid"], ["lp-old", "duplicate"]]);
    expect(db.tables.case_events.map((e) => e.event_name)).toEqual(["payment_succeeded", "payment_duplicate"]);
    expect(sendEmail).toHaveBeenCalledTimes(1);
  });

  it("an unreadable answer from Cardcom leaves the page open, so no second page can open beside it", async () => {
    const db = fakeDb({ attempts: [{ id: "a1", case_id: CASE, low_profile_id: "lp-new", status: "open" }] });
    const fetch = vi.fn(async () => new Response("gateway error", { status: 502 }));
    const handler = load("supabase/functions/cardcom-notify/index.ts", {
      adminClient: () => db.db, tokenMatches: async () => true, fetch,
      ...attempts, notifyAdminIfReady, sendEmail, wrap: String, esc: String, ADMIN_EMAIL: "", SITE_URL: "",
    });
    await handler(hook());
    expect(db.tables.payment_attempts[0].status).toBe("open");
    expect(db.tables.cases[0].payment_succeeded).toBe(false);
  });

  it("a declined charge is recorded as a failed attempt", async () => {
    const db = fakeDb({ attempts: [{ id: "a1", case_id: CASE, low_profile_id: "lp-new", status: "open" }] });
    const { handler } = notifyWith(db, approved({ ResponseCode: 33 }));
    await handler(hook());
    expect(db.tables.cases[0].payment_succeeded).toBe(false);
    expect(db.tables.payment_attempts[0]).toMatchObject({ status: "failed", failure_code: "declined" });
  });

  it.each([
    ["declined", { ResponseCode: 33 }],
    ["wrong amount", { Amount: 100 }],
    ["another terminal", { TerminalNumber: 999 }],
    ["another currency", { CoinId: 2 }],
  ])("%s: the case stays unpaid", async (_name, over) => {
    const db = fakeDb();
    const { handler } = notifyWith(db, approved(over));
    expect((await (await handler(hook())).json()).ok).toBe(false);
    expect(db.tables.cases[0].payment_succeeded).toBe(false);
    expect(db.db.functions.invoke).not.toHaveBeenCalled();
  });

  it("without the URL token nothing is checked or changed", async () => {
    const db = fakeDb();
    const { handler, fetch } = notifyWith(db, approved());
    const res = await handler(new Request("https://fn.test/cardcom-notify?token=wrong", { method: "POST", body: "{}" }));
    expect(res.status).toBe(401);
    expect(fetch).not.toHaveBeenCalled();
  });
});
