import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import { hebrewAuthError } from "@/lib/authErrors";
import { MIN_PASSWORD_LENGTH, cameFromRecoveryLink, newPasswordError, recoveryLinkFailed } from "@/lib/passwordReset";

type Stage = "checking" | "ready" | "invalid" | "done";

/** Opened from the recovery email: the link signs the customer in only to choose a new password. */
export default function ResetPasswordPage() {
  const navigate = useNavigate();
  const [stage, setStage] = useState<Stage>("checking");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const { hash, search } = window.location;
    if (recoveryLinkFailed(hash, search)) { setStage("invalid"); return; }
    let settled = false;
    let fromLink = cameFromRecoveryLink();
    const ready = () => { settled = true; setStage((s) => (s === "done" ? s : "ready")); };
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY") { fromLink = true; ready(); }
      else if (event === "SIGNED_IN" && session && fromLink) ready();
    });
    // An ordinary signed-in visit is not enough: the form opens only for a visit that came from the email.
    supabase.auth.getSession().then(({ data }) => { if (data.session && fromLink) ready(); });
    // A valid link is exchanged for a session within a moment; without one, the link is not usable.
    const timer = window.setTimeout(() => { if (!settled) setStage("invalid"); }, fromLink ? 8000 : 2500);
    return () => { sub.subscription.unsubscribe(); window.clearTimeout(timer); };
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const invalid = newPasswordError(password, confirm);
    if (invalid) { setError(invalid); return; }
    setSaving(true); setError("");
    const { error: updateError } = await supabase.auth.updateUser({ password });
    setSaving(false);
    if (updateError) { setError(hebrewAuthError(updateError.message)); return; }
    setStage("done");
  };

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-4">
      <div className="w-full max-w-md pb-24 md:pb-0">
        <div className="text-center mb-8">
          <Link to="/" className="inline-block" aria-label="EASY MORTE, לדף הבית">
            <div className="w-14 h-14 rounded-xl bg-gold-gradient flex items-center justify-center mx-auto mb-3">
              <span className="font-display font-black text-accent-foreground text-xl">EM</span>
            </div>
          </Link>
          <h1 className="font-display text-2xl font-black text-foreground">בחירת סיסמה חדשה</h1>
        </div>

        <div className="bg-card rounded-2xl p-6 shadow-card border border-border space-y-4">
          {stage === "checking" && (
            <div role="status" className="flex flex-col items-center gap-3 py-6 text-sm text-muted-foreground">
              <Loader2 className="h-6 w-6 animate-spin text-primary" />בודקים את הקישור...
            </div>
          )}

          {stage === "invalid" && (
            <div role="alert" className="space-y-4 text-center">
              <h2 className="font-display text-lg font-bold text-foreground">הקישור אינו בתוקף</h2>
              <p className="text-sm text-muted-foreground leading-relaxed">
                קישור לשחזור סיסמה תקף לזמן קצר ולשימוש אחד. אפשר לבקש קישור חדש, והוא יישלח לכתובת המייל של החשבון.
              </p>
              <Button asChild variant="cta" className="w-full" size="lg"><Link to="/auth?forgot=1">בקשת קישור חדש</Link></Button>
            </div>
          )}

          {stage === "done" && (
            <div role="status" className="space-y-4 text-center">
              <h2 className="font-display text-lg font-bold text-foreground">הסיסמה עודכנה</h2>
              <p className="text-sm text-muted-foreground">מעכשיו נכנסים לחשבון עם הסיסמה החדשה. התיק והפרטים שמילאתם נשארו כפי שהיו.</p>
              <Button variant="cta" className="w-full" size="lg" onClick={() => navigate("/dashboard")}>כניסה לאזור האישי</Button>
            </div>
          )}

          {stage === "ready" && (
            <form onSubmit={submit} className="space-y-4" noValidate>
              <p className="text-sm text-muted-foreground">בחרו סיסמה חדשה לחשבון, באורך {MIN_PASSWORD_LENGTH} תווים לפחות.</p>
              <div>
                <Label htmlFor="new-password">סיסמה חדשה</Label>
                <div className="relative">
                  <Input id="new-password" type={show ? "text" : "password"} autoComplete="new-password" dir="ltr" required className="pl-10"
                    value={password} onChange={(e) => { setPassword(e.target.value); setError(""); }} aria-invalid={!!error} aria-describedby={error ? "reset-error" : undefined} />
                  <button type="button" onClick={() => setShow(!show)} aria-label={show ? "הסתרת הסיסמה" : "הצגת הסיסמה"}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
                    {show ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>
              <div>
                <Label htmlFor="confirm-password">אימות הסיסמה</Label>
                <Input id="confirm-password" type={show ? "text" : "password"} autoComplete="new-password" dir="ltr" required
                  value={confirm} onChange={(e) => { setConfirm(e.target.value); setError(""); }} aria-invalid={!!error} />
              </div>
              {error && <p id="reset-error" role="alert" className="text-sm text-destructive">{error}</p>}
              <Button type="submit" variant="cta" className="w-full" size="lg" disabled={saving}>
                {saving ? "שומרים..." : "שמירת הסיסמה החדשה"}
              </Button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
