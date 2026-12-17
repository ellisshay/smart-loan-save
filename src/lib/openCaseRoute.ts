import { supabase } from "@/integrations/supabase/client";
import { chooseOpenCase, type IntakeRoute, type OpenCaseRow } from "@/lib/intakeEntry";

const CASE_FIELDS = "id, case_type, status, intake_complete, payment_succeeded, goal, intake_data, updated_at, created_at, current_step";

/** The case a returning customer should continue, using the same rule on every entry. */
export async function resolveOpenCaseRoute(userId: string): Promise<IntakeRoute> {
  const { data } = await supabase.from("cases").select(CASE_FIELDS).eq("user_id", userId);
  const rows = (data || []) as OpenCaseRow[];
  const ids = rows.map((row) => row.id);
  const uploaded: Record<string, string[]> = {};
  if (ids.length) {
    const { data: docs } = await supabase.from("case_documents").select("case_id, doc_type").in("case_id", ids);
    for (const doc of docs || []) {
      const list = uploaded[doc.case_id] || [];
      list.push(doc.doc_type);
      uploaded[doc.case_id] = list;
    }
  }
  return chooseOpenCase(rows, uploaded);
}
