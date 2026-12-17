/**
 * The two public entry points. Both lead to a free check, not to a paid case:
 * the label must say so, and the paid service is named separately.
 */
export const MORTGAGE_STARTS = {
  new: { short: "משכנתא חדשה", label: "בדיקה חינם למשכנתא חדשה", choice: "אני צריך משכנתא חדשה", sub: "בדיקת סכום מימון ויכולת החזר", href: "/mortgage-check" },
  refi: { short: "מחזור משכנתא", label: "בדיקה חינם למחזור משכנתא", choice: "יש לי משכנתא קיימת", sub: "בדיקת כדאיות מחזור ופוטנציאל חיסכון", href: "/balance-check" },
} as const;

export const FREE_VS_PAID =
  "שתי הבדיקות חינם וללא התחייבות. פתיחת תיק ומכרז בנקים הם שירות בתשלום, 3,450 ₪, רק אם תבחרו להמשיך.";

export const CHECK_DATA_CARRIES = "הנתונים שמסרתם בבדיקה עוברים איתכם לטופס התיק, בלי להקליד אותם שוב.";
