// Pure rules and wording for payment reminders: who gets which reminder, and when to stop.
// The scheduled function and the regression tests share this file.

// Kept local so this file stays free of runtime-specific imports and can be tested in the browser toolchain.
const SITE_URL = "https://www.easymorte.co.il";
const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

export type ReminderKind = "payment_24h" | "payment_72h" | "payment_7d";
export const PAYMENT_REMINDER_STAGES: ReadonlyArray<{ kind: ReminderKind; hours: number }> = [
  { kind: "payment_24h", hours: 24 },
  { kind: "payment_72h", hours: 72 },
  { kind: "payment_7d", hours: 168 },
];
/** Nothing is sent this long after the questionnaire was submitted, also when the job was down. */
export const REMINDER_MAX_HOURS = 240;
export const REMINDER_MAX_ATTEMPTS = 3;

const CLOSED = new Set(["ClosedWon", "ClosedLost"]);

/**
 * Payment reminders go to real customers, so they stay off until the owner turns them on:
 * only the exact value "true" in the PAYMENT_REMINDERS_ENABLED secret enables them.
 * Unset, empty, "1", "yes" or anything else keeps them off, also after the launch migration.
 */
export function paymentRemindersSwitchedOn(value: string | null | undefined) {
  return value === "true";
}

export type ReminderCase = {
  intake_complete: boolean;
  payment_succeeded: boolean;
  status: string;
  intake_completed_at: string | null;
};

/** Reminders stop after payment, after the case was closed or cancelled, and after an opt-out. */
export function remindersStopped(c: ReminderCase, optedOut: boolean, cancelRequested: boolean) {
  return c.payment_succeeded || !c.intake_complete || CLOSED.has(c.status) || optedOut || cancelRequested || !c.intake_completed_at;
}

/**
 * The one reminder to send now, and the earlier ones to record as skipped.
 * `recorded` holds every kind that already has a row and must not be sent again.
 * A case never gets two reminders in one run, and never an earlier reminder after a later one.
 */
export function duePaymentReminder(completedAt: string | null, now: number, recorded: readonly string[]) {
  const none = { send: null as ReminderKind | null, skip: [] as ReminderKind[] };
  if (!completedAt) return none;
  const hours = (now - new Date(completedAt).getTime()) / 3_600_000;
  if (!Number.isFinite(hours) || hours < PAYMENT_REMINDER_STAGES[0].hours || hours > REMINDER_MAX_HOURS) return none;
  const lastRecorded = PAYMENT_REMINDER_STAGES.reduce((max, s, i) => (recorded.includes(s.kind) ? i : max), -1);
  const candidates = PAYMENT_REMINDER_STAGES.filter((s, i) => i > lastRecorded && s.hours <= hours).map((s) => s.kind);
  if (!candidates.length) return none;
  return { send: candidates[candidates.length - 1], skip: candidates.slice(0, -1) };
}

/** A failed send is tried again on a later run, up to the limit. */
export const canRetryReminder = (status: string, attempts: number) => status === "failed" && attempts < REMINDER_MAX_ATTEMPTS;

export const paymentLink = (caseId: string) => `${SITE_URL}/dashboard/payment?caseId=${encodeURIComponent(caseId)}`;
export const intakeLink = (caseId: string) => `${SITE_URL}/intake?caseId=${encodeURIComponent(caseId)}`;
export const stopLink = (token: string) => `${SITE_URL}/reminders/stop?t=${encodeURIComponent(token)}`;

const SUBJECTS: Record<ReminderKind, string> = {
  payment_24h: "התיק שלך מוכן, נשאר רק התשלום",
  payment_72h: "התיק שלך שמור וממתין לתשלום",
  payment_7d: "תזכורת אחרונה: התיק שלך ממתין לתשלום",
};
const LEADS: Record<ReminderKind, string> = {
  payment_24h: "סיימת למלא את פרטי התיק, וכל מה שמילאת שמור אצלנו.",
  payment_72h: "פרטי התיק שמילאת שמורים אצלנו, והתיק עדיין ממתין לתשלום.",
  payment_7d: "זו התזכורת האחרונה שנשלח על התיק הזה. הפרטים שמילאת נשארים שמורים, ואפשר לחזור אליהם בכל עת.",
};

/** Subject, title and body of one reminder. No deadline, discount or urgency is ever claimed. */
export function reminderEmail(kind: ReminderKind, firstName: string, caseNumber: string, caseId: string, stopToken: string) {
  const name = String(firstName || "").trim();
  return {
    subject: SUBJECTS[kind],
    title: name ? `שלום ${name},` : "שלום,",
    body: `<p>${LEADS[kind]}</p>
<p>מספר התיק: <b dir="ltr">${esc(caseNumber)}</b>. עלות השירות: <b>3,450 ₪</b> כולל מע״מ.</p>
<p>בדיקת התיק מתחילה לאחר אישור התשלום וקבלת כל מסמכי החובה, ונמשכת עד 72 שעות. הקישור כאן מוביל ישירות לשלב התשלום של התיק.</p>
<p style="font-size:13px;color:#627b80">לא מעוניינים בתזכורות נוספות? <a href="${esc(stopLink(stopToken))}" style="color:#0d756f">להפסקת התזכורות</a>.</p>`,
    ctaText: "להמשך לתשלום",
    ctaUrl: paymentLink(caseId),
  };
}
