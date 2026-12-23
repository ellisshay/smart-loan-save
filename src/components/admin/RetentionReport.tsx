import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { RETENTION_RULE_LABELS, summarizeRetention, type RetentionRow } from "@/lib/retention";

/** Shows what the retention rules would delete. Read-only: nothing is deleted from here. */
export default function RetentionReport() {
  const [rows, setRows] = useState<RetentionRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const run = async () => {
    setBusy(true); setError(null);
    const { data, error: e } = await supabase.rpc("retention_report" as never);
    setBusy(false);
    if (e) return setError(e.message);
    setRows((data as RetentionRow[]) || []);
  };

  const summary = rows ? summarizeRetention(rows) : {};
  return (
    <section aria-labelledby="retention-title" className="p-4 space-y-3 border-t border-border">
      <h2 id="retention-title" className="font-bold text-foreground">דוח שמירת מידע</h2>
      <p className="text-sm text-muted-foreground">הדוח מציג מה היה נמחק לפי כללי השמירה. הוא לא מוחק דבר ואינו מתוזמן. תאריך סגירת תיק מחושב לפי העדכון האחרון של תיק סגור.</p>
      <Button variant="outline" size="sm" onClick={run} disabled={busy}>{busy ? "מפיק..." : "הפקת דוח (ללא מחיקה)"}</Button>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {rows && (rows.length === 0
        ? <p className="text-sm text-foreground">אין כרגע מידע שתקופת השמירה שלו הסתיימה.</p>
        : <ul className="text-sm space-y-1">
            {Object.entries(summary).map(([rule, s]) => (
              <li key={rule}>
                <span className="font-semibold text-foreground">{RETENTION_RULE_LABELS[rule] ?? rule}:</span>{" "}
                {[s.cases && `${s.cases} תיקים`, s.documents && `${s.documents} מסמכים`, s.entries && `${s.entries} רשומות`, s.held && `${s.held} בהקפאה משפטית (לא יימחקו)`].filter(Boolean).join(", ")}
              </li>
            ))}
          </ul>)}
    </section>
  );
}
