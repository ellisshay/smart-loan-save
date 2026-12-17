import { NEW_CASE_STEPS, REFI_CASE_STEPS, EQUITY_SOURCES, REFI_REASONS, SERVICE_GOALS, type CaseType } from "@/types/intake";
import { completedIntakeSteps } from "@/lib/intakeCompletion";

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


Object.assign(LABELS, {
  idNumber: "מספר תעודת זהות", birthDate: "תאריך לידה", additionalCitizenship: "אזרחות נוספת", citizenshipDetails: "פרטי אזרחות", hasPrenup: "הסכם ממון", isDivorced: "גרוש/ה", hasAlimony: "תשלום מזונות", alimonyAmount: "סכום מזונות",
  date: "תאריך", zipCode: "מיקוד שנשמר בעבר", timing: "מועד רכישה מתוכנן", propertyType: "סוג נכס", value: "שווי נכס", equity: "הון עצמי", borrowers: "מספר לווים", income: "הכנסה חודשית", obligations: "החזרים קיימים", currentPayment: "החזר נוכחי", yearsLeft: "שנים שנותרו",
  areaType: "אזור", hasWarningNote: "הערת אזהרה", equitySources: "מקורות ההון", isEquityInAccount: "ההון בחשבון", hasExistingMortgage: "משכנתא קיימת",
  contractType: "סוג חוזה", hasLeasingCar: "רכב ליסינג", businessSeniority: "ותק העסק", monthlyAvgSelfEmployed: "הכנסה חודשית ממוצעת כעצמאי", hasOpenTaxDebts: "חובות מס פתוחים", otherIncomeSource: "מקור הכנסה אחרת",
  b2AdditionalIncomeSource: "לווה 2: מקור הכנסה נוספת", hasSignificantCreditCards: "חיובים משמעותיים בכרטיסי אשראי", hasGuarantees: "ערבויות", hasDelinquentDebt: "חוב בפיגור", incomeChangeExpected: "שינוי צפוי בהכנסה", incomeChangeDetails: "פרטי שינוי בהכנסה",
  riskLevel: "רמת סיכון שנבחרה", stabilityPriority: "עדיפות ליציבות", primeExposure: "חשיפה לפריים", indexExposure: "חשיפה למדד",
  hasUpcomingRateChange: "שינוי ריבית קרוב", rateChangeDate: "מועד שינוי ריבית", hasExitPenalties: "עמלות פירעון", exitPenaltyEstimate: "הערכת עמלת פירעון", hasRecentAppraisal: "שמאות עדכנית",
  confirmTruthful: "אישור נכונות המידע", termsAccepted: "אישור תנאים", privacyAccepted: "אישור פרטיות", dataUsageAccepted: "אישור שימוש במידע", fullName: "שם החותם", signedAt: "מועד חתימה", signature: "חתימה",
  borrower1: "לווה 1", borrower2: "לווה 2", existingLoans: "הלוואות קיימות", lender: "מלווה", balance: "יתרה", monthlyPayment: "החזר חודשי", endDate: "מועד סיום",
  tracks: "מסלולי משכנתא", trackType: "סוג מסלול", principalBalance: "יתרת קרן", interestRate: "ריבית (%)", isIndexed: "צמוד למדד", exitDate: "מועד יציאה", exitPenalty: "עמלת פירעון", completed: "סימון השלמה שמור",
});
Object.assign(VALUES, { low: "נמוכה", medium: "בינונית", high: "גבוהה", center: "מרכז", periphery: "פריפריה", permanent: "קבוע", temporary: "זמני", up: "עלייה", down: "ירידה", none: "ללא שינוי" });
Object.assign(VALUES, { first: "משכנתא ראשונה", upgrade: "משפרי דיור", refi: "מחזור משכנתא", now: "בחודש הקרוב", "3m": "תוך 3 חודשים", later: "בהמשך", apartment: "דירה", house: "בית פרטי" });
for (const option of [...EQUITY_SOURCES, ...REFI_REASONS, ...SERVICE_GOALS]) VALUES[option.value] = option.label;

export interface SavedAnswer { label: string; value: string }
/** Staff editing uses the existing dashboard, whose case loading permits admins. */
export function adminCaseContinuePath(caseId: string, stepKey?: string) {
  const params = new URLSearchParams({ caseId });
  if (stepKey) params.set("step", stepKey);
  return `/intake?${params.toString()}`;
}
/** Flatten saved answers without losing nested borrowers or arrays of loans/tracks. */
export function savedAnswerRows(value: unknown, prefix = ""): SavedAnswer[] {
  if (!value || typeof value !== "object") return [];
  return Object.entries(value).flatMap(([key, val]) => {
    if (val === null || val === undefined || val === "" || (typeof val === "number" && !Number.isFinite(val))) return [];
    // A removed second borrower must not reappear from legacy stored data.
    if (key === "borrower2" && (value as any).borrowerCount !== "2") return [];
    const baseKey = /^b2[A-Z]/.test(key) ? key[2].toLowerCase() + key.slice(3) : key;
    const label = prefix + (LABELS[key] || (key !== baseKey && LABELS[baseKey] ? "לווה 2: " + LABELS[baseKey] : key));
    if (key === "signature") return [{ label, value: "נחתם" }]; // Never render raw image/signature payloads.
    if (Array.isArray(val)) {
      if (!val.length) return [];
      if (val.some(item => item && typeof item === "object")) return val.flatMap((item, i) => savedAnswerRows(item, `${label} ${i + 1} · `));
      return [{ label, value: val.map(item => VALUES[String(item)] || String(item)).join(", ") }];
    }
    if (typeof val === "object") return savedAnswerRows(val, label + " · ");
    return [{ label, value: typeof val === "boolean" ? (val ? "כן" : "לא") : typeof val === "number" ? val.toLocaleString("en-US") : VALUES[String(val)] || String(val) }];
  });
}

export function adminIntakeOverview(data: Record<string, any>, type: CaseType, currentStep: number, settledDocTypes: string[] = []) {
  const steps = type === "refi" ? REFI_CASE_STEPS : NEW_CASE_STEPS;
  const current = Number.isInteger(currentStep) && currentStep >= 0 && currentStep < steps.length ? steps[currentStep] : null;
  const complete = completedIntakeSteps(data, type, settledDocTypes);
  return { current, sections: steps.filter(s => s.key !== "summary" && s.key !== "documents").map(step => {
    const rows = savedAnswerRows(data[step.key]);
    return { ...step, rows, state: complete.includes(step.key) ? "הושלם" : rows.length ? "מולא חלקית" : "טרם מולא" };
  }) };
}
