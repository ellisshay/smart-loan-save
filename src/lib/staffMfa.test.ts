import { beforeEach, describe, expect, it, vi } from "vitest";

const mfa = vi.hoisted(() => ({
  getAuthenticatorAssuranceLevel: vi.fn(),
  listFactors: vi.fn(),
  challengeAndVerify: vi.fn(),
  enroll: vi.fn(),
  unenroll: vi.fn(),
}));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { auth: { mfa } } }));

import { normalizeTotpCode, staffMfaState, startTotpEnrollment, verifyTotp } from "./staffMfa";

beforeEach(() => Object.values(mfa).forEach((m) => m.mockReset()));

describe("staff two-step verification", () => {
  it("opens only at aal2", async () => {
    mfa.getAuthenticatorAssuranceLevel.mockResolvedValue({ data: { currentLevel: "aal2" }, error: null });
    expect(await staffMfaState()).toEqual({ kind: "ok" });
  });

  it("asks for a code when a verified factor exists", async () => {
    mfa.getAuthenticatorAssuranceLevel.mockResolvedValue({ data: { currentLevel: "aal1" }, error: null });
    mfa.listFactors.mockResolvedValue({ data: { totp: [{ id: "f1", status: "verified" }] }, error: null });
    expect(await staffMfaState()).toEqual({ kind: "verify", factorId: "f1" });
  });

  it("sends to enrollment when there is no verified factor", async () => {
    mfa.getAuthenticatorAssuranceLevel.mockResolvedValue({ data: { currentLevel: "aal1" }, error: null });
    mfa.listFactors.mockResolvedValue({ data: { totp: [{ id: "f2", status: "unverified" }] }, error: null });
    expect(await staffMfaState()).toEqual({ kind: "enroll" });
  });

  it("does not open when the check fails", async () => {
    mfa.getAuthenticatorAssuranceLevel.mockResolvedValue({ data: null, error: { message: "network" } });
    expect((await staffMfaState()).kind).toBe("error");
  });

  it("accepts only six digits", () => {
    expect(normalizeTotpCode("123 456")).toBe("123456");
    expect(normalizeTotpCode("12345")).toBeNull();
    expect(normalizeTotpCode("abcdef")).toBeNull();
  });

  it("does not call the server for a malformed code, and reports a wrong code in Hebrew", async () => {
    expect((await verifyTotp("f1", "12")).ok).toBe(false);
    expect(mfa.challengeAndVerify).not.toHaveBeenCalled();
    mfa.challengeAndVerify.mockResolvedValue({ error: { message: "invalid" } });
    const r = await verifyTotp("f1", "123456");
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/הקוד שגוי/);
    mfa.challengeAndVerify.mockResolvedValue({ error: null });
    expect((await verifyTotp("f1", "123456")).ok).toBe(true);
  });

  it("removes only abandoned unverified factors before enrolling", async () => {
    mfa.listFactors.mockResolvedValue({ data: { all: [{ id: "old", factor_type: "totp", status: "unverified" }, { id: "keep", factor_type: "totp", status: "verified" }] } });
    mfa.enroll.mockResolvedValue({ data: { id: "new", totp: { qr_code: "data:image/svg+xml;x", secret: "S" } }, error: null });
    const r = await startTotpEnrollment();
    expect(mfa.unenroll).toHaveBeenCalledTimes(1);
    expect(mfa.unenroll).toHaveBeenCalledWith({ factorId: "old" });
    expect(r.enrollment?.factorId).toBe("new");
  });
});
