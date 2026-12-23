import { supabase } from "@/integrations/supabase/client";

/**
 * Two-step verification (TOTP) for staff. A staff session must be at assurance level aal2
 * before any staff screen opens. Recovery steps: docs/STAFF_MFA.md.
 */
export type MfaState =
  | { kind: "ok" }
  | { kind: "verify"; factorId: string }
  | { kind: "enroll" }
  | { kind: "error"; message: string };

export async function staffMfaState(): Promise<MfaState> {
  const { data: aal, error } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (error) return { kind: "error", message: error.message };
  if (aal?.currentLevel === "aal2") return { kind: "ok" };
  const { data: factors, error: listError } = await supabase.auth.mfa.listFactors();
  if (listError) return { kind: "error", message: listError.message };
  const verified = (factors?.totp ?? []).find((f) => f.status === "verified");
  return verified ? { kind: "verify", factorId: verified.id } : { kind: "enroll" };
}

/** Accepts only a 6-digit code; spaces typed by the user are ignored. */
export function normalizeTotpCode(input: string): string | null {
  const code = input.replace(/\s+/g, "");
  return /^\d{6}$/.test(code) ? code : null;
}

export async function verifyTotp(factorId: string, input: string): Promise<{ ok: boolean; error?: string }> {
  const code = normalizeTotpCode(input);
  if (!code) return { ok: false, error: "הקוד צריך להיות 6 ספרות" };
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code });
  return error ? { ok: false, error: "הקוד שגוי או שפג תוקפו. נסו את הקוד הבא באפליקציה." } : { ok: true };
}

export interface TotpEnrollment { factorId: string; qrCode: string; secret: string }

/** Starts enrollment. Leftover unverified factors from an abandoned attempt are removed first. */
export async function startTotpEnrollment(): Promise<{ enrollment?: TotpEnrollment; error?: string }> {
  const { data: factors } = await supabase.auth.mfa.listFactors();
  for (const f of factors?.all ?? []) {
    if (f.factor_type === "totp" && f.status !== "verified") await supabase.auth.mfa.unenroll({ factorId: f.id });
  }
  const { data, error } = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: `EASY MORTE ${new Date().toISOString().slice(0, 10)}` });
  if (error || !data) return { error: error?.message || "לא ניתן להתחיל הרשמה" };
  return { enrollment: { factorId: data.id, qrCode: data.totp.qr_code, secret: data.totp.secret } };
}
