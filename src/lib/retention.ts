/** One row of public.retention_report(): something the retention rules would delete. */
export interface RetentionRow {
  rule: string;
  object_type: string;
  object_id: string;
  case_id: string | null;
  file_path: string | null;
  due_since: string;
  held: boolean;
}

export const RETENTION_RULE_LABELS: Record<string, string> = {
  closed_case: "תיק סגור, 7 שנים ללא שינוי",
  stale_draft: "טיוטה שלא שולמה ולא הוגשה, 12 חודשים ללא פעילות",
  audit_log: "רשומת יומן מעל 7 שנים",
};

/** Groups report rows by rule, counting held items apart. */
export function summarizeRetention(rows: RetentionRow[]) {
  const out: Record<string, { cases: number; documents: number; entries: number; held: number }> = {};
  for (const r of rows) {
    const s = (out[r.rule] ??= { cases: 0, documents: 0, entries: 0, held: 0 });
    if (r.held) s.held += 1;
    else if (r.object_type === "case") s.cases += 1;
    else if (r.object_type === "document") s.documents += 1;
    else s.entries += 1;
  }
  return out;
}
