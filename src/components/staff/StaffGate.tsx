import { useCallback, useEffect, useState, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { ShieldCheck, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { hasOwnRole, type StaffArea } from "@/lib/staffAccess";
import { staffMfaState, startTotpEnrollment, verifyTotp, type MfaState, type TotpEnrollment } from "@/lib/staffMfa";
import { logAudit } from "@/lib/privacy";

type GateState = { kind: "loading" } | { kind: "denied" } | MfaState;

/**
 * Every staff screen passes through here: signed in, holds the area's role, and has
 * completed two-step verification in this session (aal2). Data access is still enforced
 * by database rules; this gate only decides whether the screen opens.
 */
export default function StaffGate({ area, children }: { area: StaffArea; children: ReactNode }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [state, setState] = useState<GateState>({ kind: "loading" });

  const check = useCallback(async () => {
    setState({ kind: "loading" });
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      navigate(`/auth?next=${encodeURIComponent(location.pathname + location.search)}`, { replace: true });
      return;
    }
    if (!(await hasOwnRole(area === "admin" ? "admin" : "mortgage_advisor"))) { setState({ kind: "denied" }); return; }
    setState(await staffMfaState());
  }, [area, navigate, location.pathname, location.search]);

  useEffect(() => { check(); }, [check]);

  if (state.kind === "ok") return <>{children}</>;

  return (
    <div dir="rtl" className="min-h-[70vh] flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 space-y-4">
        {state.kind === "loading" && <p className="flex items-center gap-2 text-muted-foreground"><Loader2 className="animate-spin" size={18} /> בודק הרשאות...</p>}
        {state.kind === "denied" && <>
          <h1 className="text-xl font-bold text-foreground">אין גישה לאזור זה</h1>
          <p className="text-sm text-muted-foreground">החשבון אינו מורשה לאזור הצוות.</p>
          <Button variant="outline" onClick={() => navigate("/")}>חזרה לאתר</Button>
        </>}
        {state.kind === "error" && <>
          <h1 className="text-xl font-bold text-foreground">לא ניתן לבדוק אימות דו-שלבי</h1>
          <p className="text-sm text-muted-foreground">{state.message}</p>
          <Button onClick={check}>נסו שוב</Button>
        </>}
        {state.kind === "verify" && <VerifyTotp factorId={state.factorId} onDone={check} />}
        {state.kind === "enroll" && <EnrollTotp onDone={check} />}
      </div>
    </div>
  );
}

function CodeForm({ submitLabel, onSubmit }: { submitLabel: string; onSubmit: (code: string) => Promise<string | null> }) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <form className="space-y-3" onSubmit={async (e) => {
      e.preventDefault();
      if (busy) return;
      setBusy(true); setError(null);
      const err = await onSubmit(code);
      setBusy(false);
      if (err) setError(err);
    }}>
      <label htmlFor="totp-code" className="block text-sm font-medium text-foreground">קוד בן 6 ספרות מאפליקציית האימות</label>
      <input id="totp-code" inputMode="numeric" autoComplete="one-time-code" dir="ltr" maxLength={7}
        value={code} onChange={(e) => setCode(e.target.value)}
        className="w-full h-12 rounded-lg border border-input bg-background px-3 text-center text-lg tracking-[0.4em]" />
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Button type="submit" variant="cta" className="w-full" disabled={busy}>{busy ? "בודק..." : submitLabel}</Button>
    </form>
  );
}

function VerifyTotp({ factorId, onDone }: { factorId: string; onDone: () => void }) {
  return <>
    <h1 className="text-xl font-bold text-foreground flex items-center gap-2"><ShieldCheck className="text-primary" size={20} /> אימות דו-שלבי</h1>
    <p className="text-sm text-muted-foreground">הזינו את הקוד שמופיע כעת באפליקציית האימות.</p>
    <CodeForm submitLabel="כניסה" onSubmit={async (code) => {
      const r = await verifyTotp(factorId, code);
      await logAudit("staff_mfa_verify", { success: r.ok });
      if (!r.ok) return r.error ?? "האימות נכשל";
      onDone();
      return null;
    }} />
    <p className="text-xs text-muted-foreground">אין גישה לאפליקציה? פנו לבעל המערכת לפי הוראות שחזור הגישה.</p>
  </>;
}

function EnrollTotp({ onDone }: { onDone: () => void }) {
  const [enrollment, setEnrollment] = useState<TotpEnrollment | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    startTotpEnrollment().then((r) => (r.enrollment ? setEnrollment(r.enrollment) : setError(r.error ?? "שגיאה")));
  }, []);
  return <>
    <h1 className="text-xl font-bold text-foreground flex items-center gap-2"><ShieldCheck className="text-primary" size={20} /> הגדרת אימות דו-שלבי</h1>
    <p className="text-sm text-muted-foreground">אזור הצוות נפתח רק אחרי אימות דו-שלבי. סרקו את הקוד באפליקציית אימות (Google Authenticator, Microsoft Authenticator או 1Password) והזינו את הקוד שמופיע בה.</p>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {!enrollment && !error && <p className="flex items-center gap-2 text-muted-foreground"><Loader2 className="animate-spin" size={18} /> מכין קוד...</p>}
    {enrollment && <>
      <img src={enrollment.qrCode} alt="קוד QR להוספת החשבון לאפליקציית האימות" className="mx-auto h-44 w-44 rounded-lg bg-white p-2" />
      <details className="text-xs text-muted-foreground">
        <summary className="cursor-pointer">אי אפשר לסרוק? הזנה ידנית</summary>
        <p dir="ltr" className="mt-2 break-all font-mono text-foreground select-all">{enrollment.secret}</p>
      </details>
      <CodeForm submitLabel="אישור והפעלה" onSubmit={async (code) => {
        const r = await verifyTotp(enrollment.factorId, code);
        await logAudit("staff_mfa_enroll", { success: r.ok });
        if (!r.ok) return r.error ?? "האימות נכשל";
        onDone();
        return null;
      }} />
    </>}
  </>;
}
