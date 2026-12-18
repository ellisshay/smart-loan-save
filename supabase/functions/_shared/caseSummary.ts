// Pure builder for the "send me all my details" email. No Deno/npm imports, so tests can run it.
const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

export const SUMMARY_COOLDOWN_MS = 60_000;
export const DRAFT_NOTICE = "כל שלב נשמר במערכת. אפשר לחזור בתוך 72 שעות ולהמשיך בדיוק מאותה נקודה.";

/** Seconds the caller still has to wait before another summary email may be sent for the case. */
export function summaryCooldownLeft(lastSentIso: unknown, nowMs: number) {
  const last = typeof lastSentIso === "string" ? Date.parse(lastSentIso) : NaN;
  if (Number.isNaN(last)) return 0;
  return Math.max(0, Math.ceil((last + SUMMARY_COOLDOWN_MS - nowMs) / 1000));
}

const SECTIONS: Array<[string, string]> = [
  ["personal", "פרטי לווים"], ["refi_goal", "מטרת מיחזור"], ["current_mortgage", "משכנתא קיימת"],
  ["property", "נכס ועסקה"], ["refi_property", "נכס נוכחי"], ["equity", "הון עצמי"], ["income", "הכנסות"],
  ["liabilities", "התחייבויות"], ["mortgage_request", "משכנתא מבוקשת"], ["preferences", "העדפות תמהיל"],
  ["refi_preferences", "העדפות תמהיל"], ["declarations", "הצהרות"],
];

// Only labelled fields are sent. ID numbers and birth dates are deliberately left out of email.
const LABELS: Record<string, string> = {
  borrowerCount: "מספר לווים", hasGuarantor: "ערבים",
  firstName: "שם פרטי", lastName: "שם משפחה", phone: "טלפון", email: "אימייל", maritalStatus: "מצב משפחתי",
  city: "עיר מגורים", address: "כתובת", dependents: "ילדים/תלויים",
  transactionType: "סוג עסקה", propertyCity: "עיר הנכס", propertyAddress: "כתובת הנכס", purchasePrice: "מחיר רכישה",
  appraisalValue: "שווי לפי שמאות", ownEquity: "הון עצמי", requestedMortgage: "משכנתא מבוקשת",
  hasSignedContract: "חוזה חתום", signingDate: "מועד חתימה", deliveryDate: "מועד מסירה",
  amount: "סכום הון עצמי", sources: "מקורות ההון", inAccount: "ההון בחשבון",
  employmentStatus: "סוג עיסוק", occupation: "תחום עיסוק", employer: "מקום עבודה", workSeniority: "ותק (חודשים)",
  grossSalary: "שכר ברוטו", monthlyNetIncome: "הכנסה נטו חודשית", averageNet3Months: "נטו ממוצע 3 חודשים",
  averageBonuses: "בונוסים ממוצעים", businessField: "תחום העסק", annualIncome: "הכנסה שנתית",
  hasAdditionalIncome: "הכנסות נוספות", rentalIncome: "הכנסה משכירות", benefitsIncome: "קצבאות",
  alimonyIncome: "מזונות", investmentIncome: "הכנסה מהשקעות", otherIncome: "הכנסה אחרת",
  b2EmploymentStatus: "לווה 2: סוג עיסוק", b2Occupation: "לווה 2: תחום עיסוק", b2Employer: "לווה 2: מקום עבודה",
  b2MonthlyNetIncome: "לווה 2: הכנסה נטו חודשית", b2AdditionalIncomeAmount: "לווה 2: הכנסה נוספת",
  existingLoanPayments: "החזרי הלוואות קיימים", usedCreditFrames: "מסגרות אשראי מנוצלות",
  creditCardMonthly: "כרטיסי אשראי חודשי", alimonyPaid: "מזונות משולמים", maxDesiredPayment: "החזר חודשי מקסימלי",
  mainGoal: "המטרה המרכזית",
  requestedAmount: "סכום משכנתא מבוקש", desiredPayment: "החזר חודשי רצוי", maxPayment: "החזר חודשי מקסימלי",
  desiredYears: "תקופה (שנים)", goal: "המטרה המרכזית",
  holdingHorizon: "אופק אחזקה", expectEarlySale: "מכירה צפויה", lowExitPenaltyImportant: "חשיבות עמלת פירעון נמוכה",
  willingToPayPenalty: "נכונות לשלם עמלת פירעון", earlyRepaymentFlexibility: "גמישות לפירעון מוקדם",
  refiReasons: "סיבות למיחזור", wantsIncrease: "הגדלת משכנתא", increaseAmount: "סכום ההגדלה",
  currentBank: "בנק נוכחי", totalBalance: "יתרה לסילוק", currentMonthlyPayment: "החזר חודשי נוכחי",
  remainingYears: "שנים שנותרו", estimatedValue: "שווי נכס מוערך", isInvestment: "נכס להשקעה",
  hasExecutionFile: "תיק הוצאה לפועל", hasLegalProceedings: "הליכים משפטיים", hasBankruptcy: "פשיטת רגל",
  hasRestrictedAccount: "חשבון מוגבל", hasBouncedChecks: "שיקים חוזרים",
};

const VALUES: Record<string, string> = {
  yes: "כן", no: "לא", single: "יחיד/ה", married: "נשוי/אה", common_law: "ידועים בציבור", divorced: "גרוש/ה", widowed: "אלמן/ה",
  second_hand: "דירה יד שנייה", new_build: "דירה מקבלן", land_build: "קרקע ובנייה", land: "קרקע", investment: "השקעה",
  salaried: "שכיר", self_employed: "עצמאי", company_owner: "בעל חברה", pensioner: "פנסיונר", unemployed: "לא עובד",
  lower_payment: "החזר חודשי נמוך", total_savings: "חיסכון בעלות הכוללת", stability: "יציבות", shorter_term: "קיצור תקופה", combined: "שילוב",
  under_5: "פחות מ־5 שנים", "5_to_10": "5 עד 10 שנים", over_10: "מעל 10 שנים", unknown: "לא ידוע",
};

function show(v: unknown): string {
  if (v === undefined || v === null || v === "" || (typeof v === "number" && Number.isNaN(v))) return "";
  if (Array.isArray(v)) return v.every((x) => typeof x !== "object") ? v.map(show).filter(Boolean).join(", ") : "";
  if (typeof v === "object") return "";
  if (typeof v === "number") return v.toLocaleString("en-US");
  const s = String(v);
  if (VALUES[s]) return VALUES[s];
  return /^\d{5,}$/.test(s) && !s.startsWith("0") ? Number(s).toLocaleString("en-US") : s;
}

const cell = 'style="padding:6px 8px;border-bottom:1px solid #e5eeec;font-size:14px;vertical-align:top"';

function rows(obj: Record<string, unknown>) {
  return Object.entries(obj)
    .filter(([k]) => LABELS[k])
    .map(([k, v]) => [LABELS[k], show(v)] as const)
    .filter(([, v]) => v)
    .map(([l, v]) => `<tr><td ${cell} width="45%"><span style="color:#526b74">${esc(l)}</span></td><td ${cell}><b>${esc(v)}</b></td></tr>`)
    .join("");
}

function block(title: string, body: string) {
  return body ? `<h2 style="font-size:16px;margin:22px 0 6px;color:#0d756f">${esc(title)}</h2><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse">${body}</table>` : "";
}

// Document names are fixed here; the request only says which document types to list. Mirrors src/types/intake.ts (parity is tested).
const DOC_LABELS: Record<string, string> = {
  id_card: "תעודות זהות כולל ספח", id_card_b2: 'ת"ז לווה 2 + ספח', payslips: "3 תלושי שכר אחרונים",
  bank_statements: "דפי עו״ש 3 חודשים אחרונים", purchase_contract: "חוזה רכישה", loan_balances: "אישור יתרות הלוואות",
  appraisal: "שמאות", land_registry: "נסח טאבו", rights_approval: "אישור זכויות",
  annual_reports: "דוחות שנתיים (עצמאי)", bookkeeping: "אישור ניהול ספרים",
  mortgage_report: "דוח יתרות משכנתא מלא (PDF)", settlement_report: "דו״ח סילוק לכל מסלול",
  other_loans: "אישורי הלוואות נוספות", existing_offer: "הצעה קיימת מבנק אחר",
};
const DOC_LABELS_REFI: Record<string, string> = { bank_statements: "דפי עו״ש 3 חודשים" };

/** The fixed name of a document type, or null for a type the service does not know. */
export function summaryDocLabel(type: string, caseType?: string | null): string | null {
  const label = (caseType === "refi" && Object.prototype.hasOwnProperty.call(DOC_LABELS_REFI, type) ? DOC_LABELS_REFI[type] : undefined)
    ?? (Object.prototype.hasOwnProperty.call(DOC_LABELS, type) ? DOC_LABELS[type] : undefined);
  return label ?? null;
}

export interface SummaryDoc { label: string; fileName?: string | null; state: "uploaded" | "deferred" | "missing" }

export function caseSummaryHtml(c: { case_number?: string; case_type?: string; intake_data?: Record<string, any> | null }, docs: SummaryDoc[] = []) {
  const intake = c.intake_data || {};
  let html = `<p>מספר תיק: <b>${esc(c.case_number)}</b> · ${c.case_type === "refi" ? "מחזור משכנתא" : "משכנתא חדשה"}</p><p>${esc(DRAFT_NOTICE)}</p>`;
  for (const [key, title] of SECTIONS) {
    const data = intake[key];
    if (!data || typeof data !== "object") continue;
    if (key === "personal") {
      html += block(title, rows(data));
      if (data.borrower1) html += block("לווה 1", rows(data.borrower1));
      if (data.borrowerCount === "2" && data.borrower2) html += block("לווה 2", rows(data.borrower2));
    } else html += block(title, rows(data));
  }
  const STATE = { uploaded: "הועלה", deferred: "יישלח במועד אחר", missing: "טרם הועלה" } as const;
  html += block("מסמכים", docs.map((d) => `<tr><td ${cell} width="60%">${esc(d.label)}${d.fileName ? `<br><span style="color:#526b74;font-size:12px">${esc(d.fileName)}</span>` : ""}</td><td ${cell}><b>${STATE[d.state]}</b></td></tr>`).join(""));
  html += `<p style="font-size:13px;color:#526b74;margin-top:20px">מטעמי פרטיות, מספרי תעודות זהות והמסמכים עצמם אינם נשלחים במייל. הם שמורים באזור האישי.</p>`;
  return html;
}
