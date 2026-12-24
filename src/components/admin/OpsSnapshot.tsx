import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { opsSnapshot, verifiedRevenue, shekels, CASE_PRICE, SLA_WARNING_HOURS, type OpsCase } from "@/lib/adminOps";

/** Operational snapshot for the administrator. Every number comes from the live cases and payment records. */
export default function OpsSnapshot({ cases }: { cases: readonly OpsCase[] }) {
  const snap = opsSnapshot(cases, Date.now());

  // Verified card payments, as recorded by the payment webhook after Cardcom confirmed them.
  const revenue = useQuery({
    queryKey: ["admin-verified-payments"],
    queryFn: async () => {
      const { data, error } = await supabase.from("case_events").select("case_id, payload")
        .eq("event_name", "payment_succeeded").order("created_at", { ascending: true }).limit(1000);
      if (error) throw error;
      return verifiedRevenue(data ?? []);
    },
  });
  // Failed and duplicate payment attempts. The table exists only after the pending database change.
  const attempts = useQuery({
    queryKey: ["admin-payment-attempts"],
    retry: false,
    queryFn: async () => {
      const count = async (status: string) => {
        const { count: n, error } = await (supabase as any).from("payment_attempts").select("id", { count: "exact", head: true }).eq("status", status);
        if (error) throw error;
        return n ?? 0;
      };
      return { failed: await count("failed"), duplicate: await count("duplicate") };
    },
  });

  const manual = revenue.data ? Math.max(0, snap.paidCases - revenue.data.cases) : null;
  const tiles: Array<{ label: string; value: string | number; hint: string; tone?: string }> = [
    { label: "תיקים בטיוטה", value: snap.drafts, hint: "השאלון טרם הושלם" },
    { label: "ממתינים לתשלום", value: snap.waitingPayment, hint: "השאלון הושלם, טרם שולם" },
    { label: "ממתינים למסמכים", value: snap.waitingDocs, hint: "שולם, התיק עדיין לא מלא" },
    { label: "שולמו ומוכנים לטיפול", value: snap.readyForReview, hint: "72 השעות התחילו", tone: snap.readyForReview ? "text-success" : undefined },
    { label: "מתקרבים לחריגה", value: snap.slaAtRisk, hint: `פחות מ־${SLA_WARNING_HOURS} שעות ליעד`, tone: snap.slaAtRisk ? "text-warning" : undefined },
    { label: "חרגו מהיעד", value: snap.slaOverdue, hint: "עברו 72 שעות ללא דוח", tone: snap.slaOverdue ? "text-destructive" : undefined },
    {
      label: "תשלומים שנכשלו",
      value: attempts.isPending ? "..." : attempts.isError ? "לא זמין" : attempts.data.failed,
      hint: attempts.isError ? "יוצג לאחר הפעלת השינוי במסד" : "ניסיונות תשלום שלא הושלמו",
      tone: attempts.data?.failed ? "text-destructive" : undefined,
    },
    {
      label: "הכנסות שהתקבלו בפועל",
      value: revenue.isPending ? "..." : revenue.isError ? "לא זמין" : shekels(revenue.data.total),
      hint: revenue.isError ? "לא הצלחנו לטעון את רישומי התשלום" : `${revenue.data?.cases ?? 0} תשלומי כרטיס מאומתים`,
    },
    { label: "פוטנציאל מתיקים פתוחים", value: shekels(snap.potentialRevenue), hint: `תיקים שטרם שולמו, לפי ${shekels(CASE_PRICE)} לתיק` },
  ];

  return (
    <section className="mb-10" aria-labelledby="ops-snapshot-title">
      <h2 id="ops-snapshot-title" className="font-display text-xl font-bold text-foreground mb-4">תמונת מצב תפעולית</h2>
      {attempts.data && attempts.data.duplicate > 0 && (
        <p role="alert" className="mb-4 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
          זוהו {attempts.data.duplicate} חיובים נוספים בתיקים שכבר שולמו. יש לבדוק מול קרדקום ולזכות את הלקוח.
        </p>
      )}
      <dl className="grid grid-cols-2 lg:grid-cols-3 gap-4">
        {tiles.map((t) => (
          <div key={t.label} className="bg-card rounded-xl p-4 shadow-card border border-border">
            <dt className="text-sm text-muted-foreground">{t.label}</dt>
            <dd className={`font-display text-2xl font-black mt-1 ${t.tone ?? "text-foreground"}`}>{t.value}</dd>
            <dd className="text-xs text-muted-foreground mt-1">{t.hint}</dd>
          </div>
        ))}
      </dl>
      {manual !== null && manual > 0 && (
        <p className="text-xs text-muted-foreground mt-3">
          {manual} תיקים נוספים סומנו כשולמו ידנית (מזומן, העברה או בדיקה). הסכום שלהם אינו מתועד במערכת ולכן אינו נכלל בהכנסות.
        </p>
      )}
    </section>
  );
}
