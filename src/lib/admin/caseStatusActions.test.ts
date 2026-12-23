import { beforeEach, describe, expect, it, vi } from "vitest";

const mock = vi.hoisted(() => ({
  updateError: null as null | { message: string },
  consent: true,
  auditOk: true,
  calls: [] as string[],
  invoke: vi.fn(),
  audit: vi.fn(),
  update: vi.fn(),
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => ({
      update: (values: unknown) => {
        mock.update(values);
        return { eq: async () => { mock.calls.push("update"); return { error: mock.updateError }; } };
      },
    }),
    functions: { invoke: (...args: unknown[]) => { mock.calls.push("email"); mock.invoke(...args); return Promise.resolve({}); } },
  },
}));

vi.mock("@/lib/privacy", () => ({
  hasConsent: async () => mock.consent,
  logAudit: async (...args: unknown[]) => { mock.calls.push("audit"); mock.audit(...args); return mock.auditOk; },
}));

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { changeCaseStatus, markSentToBank, validateSentToBank } from "./caseStatusActions";

describe("admin case screen", () => {
  it("has no bank email field, dummy address or 'email sent' message", () => {
    const page = readFileSync(resolve(__dirname, "../../pages/admin/AdminCaseDetail.tsx"), "utf8");
    expect(page).not.toContain("mortgage@bank.co.il");
    expect(page).not.toContain('type="email"');
    expect(page).not.toContain("המייל נשלח");
    expect(page).not.toMatch(/supabase\s*\.from\("cases"\)\s*\.update/);
  });
});

const valid = { bank: "בנק לאומי", sentOn: "2026-12-20", method: "bank_portal" as const };

beforeEach(() => {
  vi.clearAllMocks();
  mock.calls = [];
  mock.updateError = null;
  mock.consent = true;
  mock.auditOk = true;
});

describe("changeCaseStatus", () => {
  it("notifies the customer after a successful save", async () => {
    expect(await changeCaseStatus("case-1", "InAnalysis")).toEqual({ ok: true });
    expect(mock.calls).toEqual(["update", "email"]);
    expect(mock.invoke).toHaveBeenCalledWith("case-email", { body: { case_id: "case-1", event: "status_update" } });
  });

  it("sends no status email when the save fails", async () => {
    mock.updateError = { message: "permission denied" };
    expect(await changeCaseStatus("case-1", "InAnalysis")).toEqual({ ok: false, error: "permission denied" });
    expect(mock.invoke).not.toHaveBeenCalled();
  });
});

describe("validateSentToBank", () => {
  it("requires a bank, a past or present date and a method", () => {
    expect(validateSentToBank({ ...valid, bank: "" }, "2026-12-22")).toBe("בחרו בנק");
    expect(validateSentToBank({ ...valid, bank: "mortgage@bank.co.il" }, "2026-12-22")).toBe("בחרו בנק");
    expect(validateSentToBank({ ...valid, bank: "אחר", otherBank: " " }, "2026-12-22")).toBe("כתבו את שם הבנק");
    expect(validateSentToBank({ ...valid, sentOn: "" }, "2026-12-22")).toBe("בחרו תאריך שליחה");
    expect(validateSentToBank({ ...valid, sentOn: "2026-12-23" }, "2026-12-22")).toBe("תאריך השליחה לא יכול להיות בעתיד");
    expect(validateSentToBank({ ...valid, method: "" }, "2026-12-22")).toBe("בחרו דרך שליחה");
    expect(validateSentToBank(valid, "2026-12-22")).toBeNull();
  });
});

describe("markSentToBank", () => {
  it("saves, records bank, date and method in the audit log, then notifies the customer", async () => {
    expect(await markSentToBank("case-1", "owner-1", valid)).toEqual({ ok: true, auditLogged: true });
    expect(mock.update).toHaveBeenCalledWith({ status: "SentToBank" });
    expect(mock.audit).toHaveBeenCalledWith("share_with_bank", {
      caseId: "case-1", objectType: "case", objectId: "case-1",
      metadata: { bank: "בנק לאומי", sent_on: "2026-12-20", method: "bank_portal" },
    });
    expect(mock.calls).toEqual(["update", "audit", "email"]);
    // Nothing is emailed to a bank: the only function call is the customer's status notice.
    expect(mock.invoke).toHaveBeenCalledTimes(1);
    expect(mock.invoke.mock.calls[0][0]).toBe("case-email");
  });

  it("uses the typed name for another bank", async () => {
    await markSentToBank("case-1", "owner-1", { ...valid, bank: "אחר", otherBank: " בנק יהב " });
    expect(mock.audit.mock.calls[0][1].metadata.bank).toBe("בנק יהב");
  });

  it("does nothing without the customer's bank consent, and logs the refusal", async () => {
    mock.consent = false;
    const result = await markSentToBank("case-1", "owner-1", valid);
    expect(result).toMatchObject({ ok: false, reason: "no_consent" });
    expect(mock.update).not.toHaveBeenCalled();
    expect(mock.invoke).not.toHaveBeenCalled();
    expect(mock.audit.mock.calls[0][1]).toMatchObject({ success: false, metadata: { reason: "no_consent" } });
  });

  it("sends no customer email when the status save fails", async () => {
    mock.updateError = { message: "network" };
    const result = await markSentToBank("case-1", "owner-1", valid);
    expect(result).toMatchObject({ ok: false, reason: "save_failed" });
    expect(mock.invoke).not.toHaveBeenCalled();
    expect(mock.audit.mock.calls[0][1]).toMatchObject({ success: false, metadata: { reason: "save_failed" } });
  });

  it("rejects an incomplete form before touching the database", async () => {
    const result = await markSentToBank("case-1", "owner-1", { ...valid, method: "" });
    expect(result).toMatchObject({ ok: false, reason: "invalid" });
    expect(mock.calls).toEqual([]);
  });

  it("reports when the audit row could not be written", async () => {
    mock.auditOk = false;
    expect(await markSentToBank("case-1", "owner-1", valid)).toEqual({ ok: true, auditLogged: false });
  });
});
