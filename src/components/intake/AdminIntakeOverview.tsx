import { Link } from "react-router-dom";
import { adminCaseContinuePath, adminIntakeOverview, savedAnswerRows } from "@/lib/adminIntakeOverview";
import { isDocSettled } from "@/lib/docValidation";
import type { CaseType } from "@/types/intake";
import { Button } from "@/components/ui/button";

interface Props {
  caseId: string;
  type: CaseType;
  data: Record<string, any>;
  currentStep: number;
  updatedAt: string;
  submitted: boolean;
  paid: boolean;
  docs: Array<{ doc_type: string; ai_extracted_data?: any }>;
  /** Advisor view: no payment state and no admin "continue the case" link. */
  advisorView?: boolean;
}

export default function AdminIntakeOverview({ caseId, type, data, currentStep, updatedAt, submitted, paid, docs, advisorView = false }: Props) {
  const { current, sections } = adminIntakeOverview(data, type, currentStep, docs.filter(d => isDocSettled(d.ai_extracted_data)).map(d => d.doc_type));
  const href = adminCaseContinuePath(caseId, current?.key);
  const quickRows = savedAnswerRows(data.quick_check);
  return (
    <section aria-label="תשובות והתקדמות הלקוח" className="bg-card rounded-xl p-4 sm:p-6 border border-border space-y-5 min-w-0">
      <div>
        <h2 className="text-xl font-bold text-foreground">תשובות והתקדמות הלקוח</h2>
        <p className="text-sm text-muted-foreground mt-1">המידע שמופיע כאן הוא מה שנשמר בתיק, גם אם השאלון עדיין לא הוגש.</p>
      </div>
      <div className="rounded-lg bg-primary/5 border border-primary/20 p-4 space-y-3">
        <p className="font-bold text-foreground">השלב האחרון שנשמר: {current?.title ?? "לא זוהה"}</p>
        <p className="text-sm text-muted-foreground">עדכון אחרון בתיק: {new Date(updatedAt).toLocaleString("he-IL")}</p>
        <p className="text-sm text-muted-foreground">זהו מיקום השמירה האחרון, ולא בהכרח שאלה שחסמה את הלקוח.</p>
        <div className="flex flex-wrap gap-2 text-sm">
          <span className="rounded-md bg-background px-3 py-1 border border-border">{submitted ? "השאלון הוגש" : "השאלון טרם הוגש"}</span>
          {!advisorView && <span className="rounded-md bg-background px-3 py-1 border border-border">{paid ? "תשלום אושר" : "תשלום טרם אושר"}</span>}
          <span className="rounded-md bg-background px-3 py-1 border border-border">{sections.filter(s => s.state === "הושלם").length} מתוך {sections.length} סעיפי מידע הושלמו</span>
        </div>
        {!advisorView && <Button variant="outline" asChild className="whitespace-normal h-auto min-h-10">
          <Link to={href}>פתיחת התיק להמשך טיפול</Link>
        </Button>}
      </div>
      <p className="text-xs text-muted-foreground">השלמה נקבעת לפי התשובות השמורות, בנפרד מהגשת השאלון, אישור התשלום ובדיקת המסמכים.</p>
      {quickRows.length > 0 && <details className="rounded-lg border border-border p-4">
        <summary className="cursor-pointer font-semibold text-foreground">הנתונים שנשמרו מהבדיקה הראשונית</summary>
        <p className="text-xs text-muted-foreground mt-3">תשובות הבדיקה המקוריות. תשובות השאלון למטה כוללות שינויים שנשמרו מאז.</p>
        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-4">{quickRows.map((row, i) => <div key={i} className="min-w-0"><dt className="text-xs text-muted-foreground">{row.label}</dt><dd className="text-sm font-medium break-words [overflow-wrap:anywhere]">{row.value}</dd></div>)}</dl>
      </details>}
      {sections.map(section => (
        <details key={section.key} open={section.key === current?.key || section.rows.length > 0} className="rounded-lg border border-border p-4">
          <summary className="cursor-pointer text-foreground font-semibold">
            {section.title} <span className={`inline-block text-xs font-medium rounded-full px-2 py-1 mr-2 ${section.state === "הושלם" ? "bg-success/10 text-success" : section.state === "מולא חלקית" ? "bg-warning/10 text-warning" : "bg-muted text-muted-foreground"}`}>{section.state}</span>
            {section.key === current?.key && <span className="text-xs text-primary mr-2">השלב האחרון שנשמר</span>}
          </summary>
          {section.rows.length ? (
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-4 mt-4">
              {section.rows.map((row, i) => <div key={`${row.label}-${i}`} className="min-w-0">
                <dt className="text-xs text-muted-foreground">{row.label}</dt>
                <dd className="text-sm font-medium text-foreground whitespace-pre-wrap break-words [overflow-wrap:anywhere] mt-1">{row.value}</dd>
              </div>)}
            </dl>
          ) : <p className="text-sm text-muted-foreground mt-3">לא נשמרו תשובות בסעיף זה.</p>}
        </details>
      ))}
    </section>
  );
}