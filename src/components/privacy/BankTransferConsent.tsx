import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { toast } from "@/hooks/use-toast";
import { hasConsent, recordConsent } from "@/lib/privacy";

/**
 * The separate bank_data_transfer consent, offered where the documents are collected.
 * Never pre-ticked, never combined with other consents, and recorded only by the customer
 * themself: staff completing a case by phone see its state but cannot give it.
 */
export default function BankTransferConsent({ caseId, staffMode = false, onChange }: {
  caseId?: string | null;
  staffMode?: boolean;
  onChange?: (given: boolean) => void;
}) {
  const [userId, setUserId] = useState<string | null>(null);
  const [given, setGiven] = useState<boolean | null>(null);
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (staffMode) return;
    let active = true;
    // A failed lookup must never break the documents screen: the consent then stays hidden.
    (async () => {
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (!active || !user) return;
        setUserId(user.id);
        const ok = await hasConsent(user.id, "bank_data_transfer");
        if (active) setGiven(ok);
      } catch (e) {
        console.error("bank consent lookup failed", e);
      }
    })();
    return () => { active = false; };
  }, [staffMode]);

  const save = async () => {
    if (!userId || !checked || busy) return;
    setBusy(true);
    const ok = await recordConsent(userId, "bank_data_transfer", caseId ?? undefined);
    setBusy(false);
    if (!ok) {
      toast({ title: "ההסכמה לא נשמרה", description: "נסו שוב בעוד רגע.", variant: "destructive" });
      return;
    }
    setGiven(true);
    onChange?.(true);
    toast({ title: "ההסכמה נשמרה" });
  };

  return (
    <section id="bank-consent" aria-labelledby="bank-consent-title" className="rounded-xl border border-border bg-card p-4 space-y-3">
      <h3 id="bank-consent-title" className="text-sm font-semibold text-foreground">הסכמה להעברת התיק לבנקים</h3>
      <p className="text-xs text-muted-foreground leading-relaxed">
        כדי לקבל הצעות, נעביר את פרטי השאלון והמסמכים שהעליתם לבנקים ולגופי מימון חוץ-בנקאיים שאליהם נגיש את התיק במכרז.
        המידע עובר רק אליהם ורק לצורך בדיקת המשכנתא ומתן הצעה. בלי הסכמה זו לא נעביר את התיק לאף בנק.
        אפשר לבטל את ההסכמה בכל עת ב<Link to="/dashboard/privacy" className="underline">הפרטיות שלי</Link>.
      </p>
      {staffMode ? (
        <p className="text-xs text-muted-foreground">את ההסכמה נותן הלקוח בעצמו מהאזור האישי. צוות לא יכול לתת אותה בשמו.</p>
      ) : given === null ? null : given ? (
        <p className="text-sm text-primary" role="status">נתתם הסכמה להעברת התיק לבנקים.</p>
      ) : (
        <>
          <label className="flex items-start gap-3 cursor-pointer">
            <Checkbox checked={checked} onCheckedChange={(v) => setChecked(v === true)} className="mt-0.5" aria-describedby="bank-consent-title" />
            <span className="text-sm text-foreground">אני מאשר/ת ל־EASY MORTE להעביר את פרטי התיק והמסמכים לבנקים ולגופי מימון לצורך בדיקת וקבלת הצעות משכנתא.</span>
          </label>
          <Button type="button" variant="cta" size="sm" disabled={!checked || busy} onClick={save}>
            {busy ? "שומר..." : "שמירת ההסכמה"}
          </Button>
        </>
      )}
    </section>
  );
}
