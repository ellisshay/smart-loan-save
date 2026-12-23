import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { CASE_STATUSES, type CaseStatus } from "@/types/admin";
import { borrowerName } from "@/lib/teamCase";

/** Cases assigned to the signed-in advisor. Database rules return no other case. */
export default function TeamCasesList() {
  const { data, isPending, error, refetch } = useQuery({
    queryKey: ["team-cases"],
    queryFn: async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return [];
      const { data: rows, error: e } = await supabase
        .from("cases")
        .select("id, case_number, case_type, status, created_at, updated_at, intake_data")
        .eq("assigned_advisor_id", user.id)
        .order("updated_at", { ascending: false });
      if (e) throw e;
      return rows || [];
    },
    retry: false,
  });

  if (isPending) return <div className="space-y-3"><Skeleton className="h-8 w-48" /><Skeleton className="h-24" /><Skeleton className="h-24" /></div>;
  if (error) return <div role="alert" className="space-y-3"><p>לא ניתן לטעון את התיקים.</p><Button onClick={() => refetch()}>נסו שוב</Button></div>;

  return (
    <div className="space-y-4">
      <h1 className="font-display text-2xl font-bold text-foreground">התיקים ששויכו אליי</h1>
      {data.length === 0 ? (
        <p className="text-muted-foreground">אין כרגע תיקים ששויכו אליך.</p>
      ) : (
        <ul className="grid gap-3">
          {data.map((c) => (
            <li key={c.id}>
              <Link to={`/team/cases/${c.id}`} className="block rounded-xl border border-border bg-card p-4 hover:border-primary/40">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-foreground">{borrowerName(c.intake_data)}</span>
                  <span className="text-xs text-muted-foreground">{CASE_STATUSES[c.status as CaseStatus]?.label ?? c.status}</span>
                </div>
                <p className="mt-1 text-xs text-muted-foreground font-mono">{c.case_number} · {c.case_type === "refi" ? "מחזור" : "משכנתא חדשה"}</p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
