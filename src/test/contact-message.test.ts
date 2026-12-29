import { describe, expect, it } from "vitest";
import { handleContact, contactEmailBody, MAX_PER_SENDER_PER_HOUR, type ContactDeps, type ContactInput, type ContactRow } from "../../supabase/functions/_shared/contactMessage";

// #13: the contact form. Fake database and mail sender with dummy data; nothing real is called.
type FakeOpts = {
  notifyFails?: boolean; insertFails?: boolean; readFails?: boolean;
  claimFails?: boolean; finishFails?: boolean; confirmFails?: boolean;
  /** Holds the provider call open until released, to force two requests to overlap deterministically. */
  gate?: Promise<void>;
};
function fakeDb(opts: FakeOpts = {}) {
  const rows = new Map<string, ContactRow & { input: ContactInput; last_error?: string | null }>();
  const sent: ContactInput[] = [];
  const confirmed: ContactInput[] = [];
  const calls = { claim: 0, notify: 0, confirm: 0 };
  let n = 0;
  const byId = (id: string) => [...rows.values()].find((r) => r.id === id);
  const deps: ContactDeps = {
    async findByRequest(id) {
      if (opts.readFails) throw new Error("read");
      const r = rows.get(id);
      return r ? { id: r.id, notify_status: r.notify_status, notify_attempts: r.notify_attempts, ...r.input } : null;
    },
    async insert(input) {
      if (opts.insertFails) throw new Error("insert");
      if (rows.has(input.request_id)) return "duplicate";
      const row = { id: `row-${++n}`, notify_status: "pending" as const, notify_attempts: 0, input };
      rows.set(input.request_id, row);
      return { id: row.id, notify_status: row.notify_status, notify_attempts: row.notify_attempts, ...row.input };
    },
    async countRecent(phone, email) {
      const all = [...rows.values()];
      return Math.max(all.filter((r) => r.input.phone === phone).length, all.filter((r) => r.input.email === email).length);
    },
    // Same rule as claim_contact_notify in the migration, as one synchronous check and set (atomic in JS).
    async claimNotify(id, max) {
      calls.claim++;
      if (opts.claimFails) throw new Error("claim");
      const r = byId(id);
      if (!r || r.notify_attempts >= max || !(r.notify_status === "pending" || r.notify_status === "failed")) return null;
      r.notify_status = "sending";
      r.notify_attempts += 1;
      return r.notify_attempts;
    },
    async finishNotify(id, patch) {
      const r = byId(id);
      if (opts.finishFails || !r || r.notify_status !== "sending") throw new Error("finish");
      Object.assign(r, patch);
    },
    async notify(input) {
      calls.notify++;
      if (opts.gate) await opts.gate;
      if (opts.notifyFails) throw new Error("provider");
      sent.push(input);
    },
    async confirm(input) {
      calls.confirm++;
      if (opts.confirmFails) throw new Error("confirm");
      confirmed.push(input);
    },
  };
  return { deps, rows, sent, confirmed, calls };
}

const RID = "11111111-2222-4333-8444-555555555555";
const body = (o: Record<string, string> = {}) => ({
  request_id: RID, name: "בדיקה דמה", phone: "050-000-0000", email: "test@example.com", message: "הודעת בדיקה", ...o,
});

describe("contact-message", () => {
  it("success: saves one row, then emails it", async () => {
    const f = fakeDb();
    const r = await handleContact(body(), f.deps);
    expect(r).toEqual({ status: 200, body: { saved: true, notified: true } });
    expect(f.rows.size).toBe(1);
    expect(f.sent).toHaveLength(1);
    expect(f.confirmed).toHaveLength(1);
    expect([...f.rows.values()][0]).toMatchObject({ notify_status: "sent", notify_attempts: 1 });
  });

  it("confirmation failure still reports the message as saved", async () => {
    const f = fakeDb({ confirmFails: true });
    const r = await handleContact(body(), f.deps);
    expect(r).toEqual({ status: 200, body: { saved: true, notified: true } });
    expect(f.rows.size).toBe(1);
    expect(f.confirmed).toHaveLength(0);
    expect(f.calls.confirm).toBe(1);
  });

  it("save fails: answers not saved, sends nothing", async () => {
    const f = fakeDb({ insertFails: true });
    const r = await handleContact(body(), f.deps);
    expect(r).toEqual({ status: 500, body: { saved: false, error: "not_saved" } });
    expect(f.sent).toHaveLength(0);
    expect(f.confirmed).toHaveLength(0);
  });

  it("database unreadable: not saved", async () => {
    const r = await handleContact(body(), fakeDb({ readFails: true }).deps);
    expect(r.body.saved).toBe(false);
  });

  it("email fails: the message stays saved and the visitor is told it was received", async () => {
    const f = fakeDb({ notifyFails: true });
    const r = await handleContact(body(), f.deps);
    expect(r).toEqual({ status: 200, body: { saved: true, notified: false } });
    expect([...f.rows.values()][0]).toMatchObject({ notify_status: "failed", notify_attempts: 1, last_error: "provider_failed" });
  });

  it("retry with the same request id: no second row, no second email", async () => {
    const f = fakeDb();
    await handleContact(body(), f.deps);
    const r = await handleContact(body(), f.deps);
    expect(r.body.saved).toBe(true);
    expect(f.rows.size).toBe(1);
    expect(f.sent).toHaveLength(1);
    expect(f.confirmed).toHaveLength(1);
  });

  it("double click: two concurrent requests with one id give one row", async () => {
    const f = fakeDb();
    const [a, b] = await Promise.all([handleContact(body(), f.deps), handleContact(body(), f.deps)]);
    expect(a.body.saved && b.body.saved).toBe(true);
    expect(f.rows.size).toBe(1);
    expect(f.confirmed).toHaveLength(1);
  });

  it("a retry after a failed email tries the email again on the same row", async () => {
    const f = fakeDb({ notifyFails: true });
    await handleContact(body(), f.deps);
    const ok = fakeDb();
    // same rows, now a working sender
    const deps = { ...f.deps, notify: ok.deps.notify };
    const r = await handleContact(body(), deps);
    expect(r.body).toEqual({ saved: true, notified: true });
    expect(f.rows.size).toBe(1);
    expect([...f.rows.values()][0]).toMatchObject({ notify_status: "sent", notify_attempts: 2 });
  });

  it("rejects bad input without saving", async () => {
    const f = fakeDb();
    for (const bad of [{ request_id: "x" }, { name: "a" }, { phone: "123" }, { email: "nope" }, { message: "" }, { name: "a\r\nBcc: x@y.z" }]) {
      const r = await handleContact(body(bad), f.deps);
      expect(r.status, JSON.stringify(bad)).toBe(400);
    }
    expect(f.rows.size).toBe(0);
  });

  it("hidden field filled by a bot: normal answer, nothing saved or sent", async () => {
    const f = fakeDb();
    const r = await handleContact(body({ website: "http://spam.example" }), f.deps);
    expect(r.body.saved).toBe(true);
    expect(f.rows.size).toBe(0);
    expect(f.sent).toHaveLength(0);
    expect(f.confirmed).toHaveLength(0);
  });

  it("allows 3 messages an hour from one phone and refuses the 4th in Hebrew", async () => {
    const f = fakeDb();
    for (let i = 0; i < 3; i++) {
      const ok = await handleContact(body({ request_id: `11111111-2222-4333-8444-55555555555${i}`, email: `a${i}@example.com` }), f.deps);
      expect(ok.status).toBe(200);
    }
    const r = await handleContact(body({ request_id: "11111111-2222-4333-8444-666666666666", email: "other@example.com" }), f.deps);
    expect(r).toEqual({ status: 429, body: { saved: false, error: "too_many", message: "נשלחו יותר מדי הודעות, נסו שוב מאוחר יותר" } });
    expect(f.rows.size).toBe(3);
  });

  it("refuses the 4th message an hour from one email, even from different phones", async () => {
    const f = fakeDb();
    for (let i = 0; i < MAX_PER_SENDER_PER_HOUR; i++) {
      await handleContact(body({ request_id: `11111111-2222-4333-8444-55555555555${i}`, phone: `050000000${i}` }), f.deps);
    }
    const r = await handleContact(body({ request_id: "11111111-2222-4333-8444-666666666666", phone: "0509999999" }), f.deps);
    expect(r.status).toBe(429);
    expect(f.sent).toHaveLength(3);
  });

  it("refuses a name over 100 characters and a message over 2000", async () => {
    const f = fakeDb();
    expect((await handleContact(body({ name: "א".repeat(101) }), f.deps)).body.error).toBe("invalid_name");
    expect((await handleContact(body({ message: "א".repeat(2001) }), f.deps)).body.error).toBe("invalid_message");
    expect(f.rows.size).toBe(0);
  });

  it("escapes everything the visitor typed in the email", () => {
    const html = contactEmailBody({ request_id: RID, name: "<b>x</b>", phone: "0500000000", email: "a@b.co", message: "<script>alert(1)</script>\nשורה", source_path: "/contact" });
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain("<br>שורה");
  });

  it("two concurrent requests with one id: one row and exactly one provider call (deterministic overlap)", async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    const f = fakeDb({ gate });
    const first = handleContact(body(), f.deps);
    // Let the first request claim and enter the provider call, which is held open.
    await new Promise((r) => setTimeout(r, 0));
    expect(f.calls.notify).toBe(1);
    const second = await handleContact(body(), f.deps);
    expect(second).toEqual({ status: 200, body: { saved: true, notified: false } });
    release();
    expect(await first).toEqual({ status: 200, body: { saved: true, notified: true } });
    expect(f.rows.size).toBe(1);
    expect(f.calls.claim).toBe(2);
    expect(f.calls.notify).toBe(1);
    expect(f.sent).toHaveLength(1);
    expect([...f.rows.values()][0]).toMatchObject({ notify_status: "sent", notify_attempts: 1 });
  });

  it("after a send, a retry does not claim again", async () => {
    const f = fakeDb();
    await handleContact(body(), f.deps);
    await handleContact(body(), f.deps);
    expect(f.calls.claim).toBe(1);
    expect(f.sent).toHaveLength(1);
  });

  it("the state update after a sent email fails: reported, not shown as a clean send", async () => {
    const f = fakeDb({ finishFails: true });
    const r = await handleContact(body(), f.deps);
    expect(r).toEqual({ status: 200, body: { saved: true, notified: true, error: "notify_state_not_saved" } });
    expect(f.sent).toHaveLength(1);
  });

  it("the state update after a failed email fails: reported, message stays saved", async () => {
    const f = fakeDb({ notifyFails: true, finishFails: true });
    const r = await handleContact(body(), f.deps);
    expect(r).toEqual({ status: 200, body: { saved: true, notified: false, error: "notify_state_not_saved" } });
    expect(f.rows.size).toBe(1);
  });

  it("the claim itself fails: saved, nothing sent, reported", async () => {
    const f = fakeDb({ claimFails: true });
    const r = await handleContact(body(), f.deps);
    expect(r).toEqual({ status: 200, body: { saved: true, notified: false, error: "notify_claim_failed" } });
    expect(f.sent).toHaveLength(0);
    expect(f.rows.size).toBe(1);
  });

  it("lost the claim and the state can't be read: saved, reported", async () => {
    const f = fakeDb();
    // Another request already holds the claim.
    await f.deps.insert({ request_id: RID, name: "בדיקה דמה", phone: "0500000000", email: "test@example.com", message: "הודעת בדיקה", source_path: "/contact" });
    Object.assign([...f.rows.values()][0], { notify_status: "sending", notify_attempts: 1 });
    const read = f.deps.findByRequest;
    let reads = 0;
    f.deps.findByRequest = async (id) => { if (++reads > 1) throw new Error("read"); return read(id); };
    const r = await handleContact(body(), f.deps);
    expect(r).toEqual({ status: 200, body: { saved: true, notified: false, error: "notify_state_unavailable" } });
    expect(f.sent).toHaveLength(0);
  });

  it("rejects reusing another visitor's un-notified request_id with spoofed content", async () => {
    const f = fakeDb({ notifyFails: true });
    await handleContact(body(), f.deps);
    const ok = fakeDb();
    const deps = { ...f.deps, notify: ok.deps.notify };
    const spoofed = await handleContact(body({ name: "תוקף", message: "תוכן מזויף" }), deps);
    expect(spoofed).toEqual({ status: 409, body: { saved: false, error: "request_id_conflict" } });
    expect(ok.sent).toHaveLength(0);
    expect([...f.rows.values()][0]).toMatchObject({ notify_status: "failed", notify_attempts: 1 });
  });
});
