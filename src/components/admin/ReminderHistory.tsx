import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { REMINDER_LABELS, REMINDER_STATUS_LABELS } from "@/lib/adminOps";

type Row = { id: string; case_id: string; kind: string; status: string; created_at: string; sent_at: string | null };

/** Reminder history: every automatic reminder and its outcome. For one case, or the latest across cases. */
export default function ReminderHistory({ caseId, caseNumbers }: { caseId?: string; caseNumbers?: Record<string, string> }) {
  const history = useQuery({
    queryKey: ["admin-reminder-history", caseId ?? "all"],
    retry: false,
    queryFn: async () => {
      let q = (supabase as any).from("case_reminders").select("id, case_id, kind, status, created_at, sent_at")
        .order("created_at", { ascending: false }).order("id", { ascending: false }).limit(caseId ? 20 : 15);
      if (caseId) q = q.eq("case_id", caseId);
      const { data, error } = await q;
      if (error) throw error;
      return (data ?? []) as Row[];
    },
  });

  const titleId = caseId ? "case-reminders-title" : "reminders-title";
  return (
    <section className={caseId ? "bg-card rounded-xl p-6 shadow-card border border-border" : "mt-8 bg-card rounded-xl p-5 border border-border"} aria-labelledby={titleId}>
      <h2 id={titleId} className="font-display text-lg font-bold text-foreground mb-1">היסטוריית תזכורות</h2>
      <p className="text-xs text-muted-foreground mb-4">תזכורות מייל אוטומטיות ללקוחות שהשלימו תיק וטרם שילמו: אחרי 24 שעות, 72 שעות ו־7 ימים.</p>
      {history.isPending ? <p role="status" className="text-sm text-muted-foreground">טוענים תזכורות...</p> : history.isError ? (
        <div role="alert" className="text-sm text-muted-foreground space-y-2">
          <p>היסטוריית התזכורות אינה זמינה. היא תופיע לאחר הפעלת השינוי במסד, ועד אז לא נשלחות תזכורות תשלום.</p>
          <Button variant="outline" size="sm" onClick={() => history.refetch()}>נסה שוב</Button>
        </div>
      ) : history.data.length === 0 ? <p className="text-sm text-muted-foreground">{caseId ? "לא נשלחו תזכורות בתיק הזה" : "עדיין לא נשלחו תזכורות"}</p> : (
        <ul className="space-y-2">
          {history.data.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted/50 p-3 text-sm">
              <span className="font-semibold text-foreground">{REMINDER_LABELS[r.kind] ?? r.kind}</span>
              <span className="text-muted-foreground">
                {!caseId && <Link to={`/admin/cases/${r.case_id}`} className="text-primary underline ml-2" dir="ltr">{caseNumbers?.[r.case_id] ?? "לתיק"}</Link>}
                {REMINDER_STATUS_LABELS[r.status] ?? r.status} · {new Date(r.sent_at ?? r.created_at).toLocaleString("he-IL")}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
