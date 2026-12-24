import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { opsSnapshot, verifiedRevenue, externalPayments, paymentExceptions, shekels, CASE_PRICE, SLA_WARNING_HOURS, type OpsCase } from "@/lib/adminOps";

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
      return { ...verifiedRevenue(data ?? []), caseIds: new Set((data ?? []).map((e) => e.case_id)) };
    },
  });
  // Payments received outside the site, as an administrator recorded them with a reference (audit log).
  const external = useQuery({
    queryKey: ["admin-external-payments"],
    queryFn: async () => {
      const { data, error } = await supabase.from("audit_log").select("case_id, metadata")
        .eq("action", "admin_payment_marked").order("created_at", { ascending: true }).limit(1000);
      if (error) throw error;
      return externalPayments(data ?? []);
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

  const proofLoaded = revenue.data && external.data;
  const exceptions = paymentExceptions(cases, proofLoaded ? { cardPaid: revenue.data.caseIds, external: external.data } : null);
  const externalTotal = [...(external.data?.values() ?? [])].reduce((sum, p) => sum + p.amount, 0);
  const externalCount = external.data?.size ?? 0;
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
      value: revenue.isPending || external.isPending ? "..." : revenue.isError || external.isError ? "לא זמין" : shekels(revenue.data.total + externalTotal),
      hint: revenue.isError || external.isError ? "לא הצלחנו לטעון את רישומי התשלום"
        : `${revenue.data?.cases ?? 0} תשלומי כרטיס מאומתים${externalCount ? `, ${externalCount} תשלומים חיצוניים באסמכתה` : ""}`,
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
      {exceptions.length > 0 && (
        <div className="mt-4 rounded-lg border border-warning/40 bg-warning/10 p-4" aria-labelledby="ops-exceptions-title">
          <h3 id="ops-exceptions-title" className="font-semibold text-foreground">חריגות הדורשות בדיקה ({exceptions.length})</h3>
          <p className="text-xs text-muted-foreground mt-1">התיקים האלה אינם נכללים בהכנסות ואינם נספרים כחריגה מ־72 השעות. המערכת לא שינתה בהם דבר.</p>
          <ul className="mt-3 space-y-2 text-sm">
            {exceptions.map((e, i) => (
              <li key={e.id ?? i}>
                {e.id
                  ? <Link to={`/admin/cases/${e.id}`} className="font-mono font-semibold text-primary underline">{e.case_number ?? "לתיק"}</Link>
                  : <span className="font-mono font-semibold">{e.case_number ?? "תיק"}</span>}
                <span className="text-foreground">: {e.reasons.join("; ")}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
