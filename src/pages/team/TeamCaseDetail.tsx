import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, Download, FileText } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import AdminIntakeOverview from "@/components/intake/AdminIntakeOverview";
import TenderSection from "@/components/tender/TenderSection";
import { openDocumentSecure } from "@/lib/privacy";
import { CASE_STATUSES, type CaseStatus } from "@/types/admin";
import { LEVEL_UI, levelOf } from "@/lib/docValidation";
import { borrowerName, TEAM_CASE_COLUMNS, type TeamCase } from "@/lib/teamCase";
import { requiredDocsFor } from "@/types/intake";

/** One assigned case: details, documents (each opening is logged) and the bank tender. */
export default function TeamCaseDetail() {
  const { id } = useParams<{ id: string }>();
  const { data, isPending, error, refetch } = useQuery({
    queryKey: ["team-case", id],
    queryFn: async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return null;
      const { data: c, error: e } = await supabase.from("cases").select(TEAM_CASE_COLUMNS)
        .eq("id", id!).eq("assigned_advisor_id", user.id).maybeSingle();
      if (e) throw e;
      if (!c) return null;
      const { data: docs, error: de } = await supabase.from("case_documents")
        .select("id, doc_type, file_name, file_path, uploaded_at, ai_extracted_data").eq("case_id", c.id);
      if (de) throw de;
      return { c: c as unknown as TeamCase, docs: docs || [] };
    },
    retry: false,
  });

  if (isPending) return <div className="space-y-3"><Skeleton className="h-8 w-64" /><Skeleton className="h-64" /></div>;
  if (error) return <div role="alert" className="space-y-3"><p>לא ניתן לטעון את התיק.</p><Button onClick={() => refetch()}>נסו שוב</Button></div>;
  if (!data) return (
    <div className="space-y-3">
      <h1 className="text-xl font-bold text-foreground">התיק לא נמצא</h1>
      <p className="text-sm text-muted-foreground">התיק לא קיים או שאינו משויך אליך.</p>
      <Link to="/team" className="text-primary underline">חזרה לתיקים שלי</Link>
    </div>
  );

  const { c, docs } = data;
  const name = borrowerName(c.intake_data);
  const docLabel = (type: string) => requiredDocsFor(c.case_type, c.intake_data).find((d) => d.type === type)?.label ?? type;

  return (
    <div className="space-y-6 min-w-0">
      <Link to="/team" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft size={16} /> חזרה לתיקים שלי</Link>
      <div>
        <h1 className="font-display text-2xl font-bold text-foreground">{name}</h1>
        <p className="text-sm text-muted-foreground font-mono">{c.case_number} · {CASE_STATUSES[c.status as CaseStatus]?.label ?? c.status}</p>
      </div>

      <AdminIntakeOverview caseId={c.id} type={c.case_type} data={c.intake_data || {}} currentStep={c.current_step} updatedAt={c.updated_at} submitted={c.intake_complete} paid={false} docs={docs} advisorView />

      <section aria-labelledby="team-docs" className="rounded-xl border border-border bg-card p-4 sm:p-6 space-y-3">
        <h2 id="team-docs" className="font-display text-lg font-bold text-foreground flex items-center gap-2"><FileText size={18} className="text-primary" /> מסמכים ({docs.length})</h2>
        <p className="text-xs text-muted-foreground">כל פתיחת מסמך נרשמת ביומן הפעולות.</p>
        {docs.length === 0 && <p className="text-sm text-muted-foreground">הלקוח טרם העלה מסמכים.</p>}
        <ul className="space-y-2">
          {docs.map((d) => {
            const lvl = levelOf(d.ai_extracted_data);
            return (
              <li key={d.id} className={`flex items-center justify-between gap-3 rounded-lg border p-3 ${lvl ? LEVEL_UI[lvl].row : "border-border"}`}>
                <div className="min-w-0">
                  <p className="text-sm text-foreground truncate">{d.file_name}</p>
                  <p className="text-xs text-muted-foreground">{docLabel(d.doc_type)} · {lvl ? LEVEL_UI[lvl].label : "טרם נבדק"}</p>
                </div>
                <button type="button" onClick={() => openDocumentSecure(d.file_path, c.id)} className="flex shrink-0 items-center gap-1 text-xs font-semibold text-primary hover:underline">
                  <Download size={14} /> צפייה
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      <TenderSection caseId={c.id} clientName={name} intake={{ ...(c.intake_data || {}), goal: c.goal }} caseStatus={CASE_STATUSES[c.status as CaseStatus]?.label ?? c.status} createdAt={c.created_at} assignedAdvisorId={c.assigned_advisor_id} />
    </div>
  );
}
