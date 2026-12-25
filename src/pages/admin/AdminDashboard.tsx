import { motion } from "framer-motion";
import { Link } from "react-router-dom";
import { useAdminCases } from "@/hooks/useAdminCases";
import { CASE_STATUSES, CaseStatus } from "@/types/admin";
import { Skeleton } from "@/components/ui/skeleton";
import EstimatedInquiries from "@/components/quickcheck/EstimatedInquiries";
import OpsSnapshot from "@/components/admin/OpsSnapshot";
import ReminderHistory from "@/components/admin/ReminderHistory";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import {
  Briefcase,
  Clock,
  AlertTriangle,
  CheckCircle2,
} from "lucide-react";

const ACTIVE_STATUSES: CaseStatus[] = ["PaymentSucceeded", "WaitingForDocs", "InAnalysis", "ReportGenerated", "SentToBank", "BankOfferReceived", "Negotiation"];
const IN_PROGRESS_STATUSES: CaseStatus[] = ["Draft", "WaitingForPayment", "CustomerReview"];
const PAST_STATUSES: CaseStatus[] = ["ClosedWon", "ClosedLost"];

export default function AdminDashboard() {
  const { cases, loading } = useAdminCases();
  const [contactPage, setContactPage] = useState(0);
  const contacts = useQuery({
    queryKey: ["admin-contact-messages", contactPage],
    queryFn: async () => {
      const { data, error, count } = await supabase.from("contact_messages")
        .select("id,name,phone,email,message,created_at,notify_status", { count: "exact" })
        .order("created_at", { ascending: false }).order("id", { ascending: false })
        .range(contactPage * 10, contactPage * 10 + 9);
      if (error) throw error;
      return { rows: data ?? [], total: count ?? 0 };
    },
  });

  const statusCounts = Object.keys(CASE_STATUSES).reduce((acc, key) => {
    acc[key as CaseStatus] = cases.filter((c) => c.status === key).length;
    return acc;
  }, {} as Record<CaseStatus, number>);

  const totalCases = cases.length;

  const urgentCases = cases.filter((c) => {
    if (c.sla_due_at) {
      return new Date(c.sla_due_at) < new Date() && c.status !== "ClosedWon" && c.status !== "ClosedLost";
    }
    const created = new Date(c.created_at);
    const hours = (Date.now() - created.getTime()) / (1000 * 60 * 60);
    return hours > 36 && c.status !== "ClosedWon" && c.status !== "ClosedLost" && c.status !== "BankOfferReceived";
  }).length;

  const pendingDocs = statusCounts.WaitingForDocs || 0;
  const readyToSend = statusCounts.ReportGenerated || 0;

  const activeClients = cases.filter((c) => ACTIVE_STATUSES.includes(c.status));
  const inProgressClients = cases.filter((c) => IN_PROGRESS_STATUSES.includes(c.status));
  const pastClients = cases.filter((c) => PAST_STATUSES.includes(c.status));

  const clientGroups = [
    { label: "לקוחות פעילים", hint: "שולם, התיק בטיפול", list: activeClients, accent: "text-success" },
    { label: "לקוחות בתהליך", hint: "ממלאים פרטים או טרם שילמו", list: inProgressClients, accent: "text-warning" },
    { label: "לקוחות עבר", hint: "תיקים שנסגרו", list: pastClients, accent: "text-muted-foreground" },
  ];

  const summaryCards = [
    { label: "סה״כ תיקים", value: totalCases, icon: Briefcase, color: "text-primary" },
    { label: "חורגים מ-SLA", value: urgentCases, icon: AlertTriangle, color: "text-destructive" },
    { label: "ממתינים למסמכים", value: pendingDocs, icon: Clock, color: "text-warning" },
    { label: "מוכנים לשליחה", value: readyToSend, icon: CheckCircle2, color: "text-success" },
  ];

  if (loading) {
    return (
      <div className="p-6 md:p-8 space-y-6">
        <Skeleton className="h-10 w-48" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[1,2,3,4].map(i => <Skeleton key={i} className="h-28 rounded-xl" />)}
        </div>
        <Skeleton className="h-48 rounded-xl" />
      </div>
    );
  }

  return (
    <div className="p-6 md:p-8">
      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
        <h1 className="font-display text-3xl font-black text-foreground mb-2">לוח בקרה</h1>
        <p className="text-muted-foreground mb-8">סקירה כללית של התיקים הפעילים</p>
      </motion.div>

      <OpsSnapshot cases={cases} />

      {/* Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-10">
        {summaryCards.map((card, i) => (
          <motion.div
            key={card.label}
            className="bg-card rounded-xl p-5 shadow-card border border-border"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: i * 0.08 }}
          >
            <div className="flex items-center gap-3 mb-3">
              <div className={`${card.color}`}>
                <card.icon size={22} />
              </div>
            </div>
            <div className="font-display text-3xl font-black text-foreground">{card.value}</div>
            <div className="text-sm text-muted-foreground mt-1">{card.label}</div>
          </motion.div>
        ))}
      </div>

      {/* Status Breakdown */}
      <motion.div
        className="bg-card rounded-xl p-6 shadow-card border border-border mb-8"
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.3 }}
      >
        <h2 className="font-display text-xl font-bold text-foreground mb-4">פילוח לפי סטטוס</h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
          {Object.entries(CASE_STATUSES).map(([key, val]) => (
            <div key={key} className="flex items-center gap-3">
              <span className={`inline-block px-3 py-1 rounded-full text-xs font-semibold ${val.color}`}>
                {statusCounts[key as CaseStatus] || 0}
              </span>
              <span className="text-sm text-foreground">{val.label}</span>
            </div>
          ))}
        </div>
      </motion.div>

      {/* Client Groups */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {clientGroups.map((group, gi) => (
          <motion.div
            key={group.label}
            className="bg-card rounded-xl p-5 shadow-card border border-border"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.3 + gi * 0.1 }}
          >
            <div className="flex items-center justify-between mb-1">
              <h2 className="font-display text-lg font-bold text-foreground">{group.label}</h2>
              <span className={`font-display text-2xl font-black ${group.accent}`}>{group.list.length}</span>
            </div>
            <p className="text-xs text-muted-foreground mb-4">{group.hint}</p>
            {group.list.length === 0 ? (
              <p className="text-muted-foreground text-sm text-center py-6">אין לקוחות בקטגוריה זו</p>
            ) : (
              <div className="space-y-2 max-h-80 overflow-y-auto">
                {group.list.map((c) => {
                  const status = CASE_STATUSES[c.status];
                  return (
                    <Link
                      key={c.id}
                      to={`/admin/cases/${c.id}`}
                      className="flex items-center justify-between p-3 rounded-lg bg-muted/50 hover:bg-muted transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-foreground text-sm truncate">{c.client_name}</div>
                        <div className="text-xs text-muted-foreground truncate">
                          {c.case_number} • {c.case_type === "refi" ? "מיחזור" : "חדשה"}
                        </div>
                      </div>
                      <span className={`shrink-0 px-2.5 py-1 rounded-full text-xs font-semibold ${status.color}`}>
                        {status.label}
                      </span>
                    </Link>
                  );
                })}
              </div>
            )}
          </motion.div>
        ))}
      </div>
      <ReminderHistory caseNumbers={Object.fromEntries(cases.map((c) => [c.id, c.case_number]))} />
      <EstimatedInquiries />
      <section className="mt-8 bg-card rounded-xl p-5 border border-border" aria-labelledby="contact-inquiries-title">
        <h2 id="contact-inquiries-title" className="font-display text-xl font-bold mb-4">פניות צור קשר</h2>
        {contacts.isPending ? <p role="status">טוענים פניות...</p> : contacts.isError ? (
          <div role="alert">לא הצלחנו לטעון את הפניות. <Button variant="outline" onClick={() => contacts.refetch()}>נסה שוב</Button></div>
        ) : contacts.data.rows.length === 0 ? <p className="text-muted-foreground">אין פניות להצגה</p> : (
          <div className="space-y-4">
            {contacts.data.rows.map((row) => (
              <article key={row.id} className="border border-border rounded-lg p-4 space-y-2 break-words">
                <h3 className="font-bold">{row.name}</h3>
                <p className="text-sm text-muted-foreground">{new Date(row.created_at).toLocaleString("he-IL")} · {row.notify_status === "sent" ? "התראה נשלחה למייל" : row.notify_status === "failed" ? "הפנייה נשמרה; משלוח ההתראה נכשל" : "התראה טרם אושרה"}</p>
                <div className="flex flex-wrap gap-4 text-sm">
                  <a href={`tel:${row.phone}`} dir="ltr" className="text-primary underline">{row.phone}</a>
                  <a href={`mailto:${row.email}`} dir="ltr" className="text-primary underline">{row.email}</a>
                </div>
                <p className="whitespace-pre-wrap">{row.message}</p>
              </article>
            ))}
          </div>
        )}
        <div className="mt-4 flex gap-3 items-center">
          <Button variant="outline" disabled={contactPage === 0 || contacts.isFetching} onClick={() => setContactPage((p) => p - 1)}>פניות קודמות</Button>
          <span className="text-sm">עמוד {contactPage + 1}</span>
          <Button variant="outline" disabled={!contacts.data || (contactPage + 1) * 10 >= contacts.data.total || contacts.isFetching} onClick={() => setContactPage((p) => p + 1)}>פניות נוספות</Button>
        </div>
      </section>
    </div>
  );
}
