# מדידה: GA4 ו-Google Ads

המדידה כבויה עד שמגדירים מזהה. גם אחרי ההגדרה, שום דבר לא נטען לפני שהגולש אישר בחלון העוגיות של האתר (`CookieConsent`, הבחירה נשמרת ב-`src/lib/consent.ts`).

| כלי | המטרה שצריך לאשר בחלון |
|---|---|
| GA4 | מדידה (`analytics`) |
| Google Ads | פרסום (`advertising`), שאלה נפרדת שמופיעה בחלון רק כש-`VITE_GOOGLE_ADS_ID` מוגדר |

ביטול האישור, בחלון "הגדרות עוגיות" או בלשונית אחרת, עוצר את הכלי מיד (`ga-disable`), מפסיק לשלוח אירועים ומוחק את העוגיות שלו (`_ga*`, `_gcl_*`). ברירת המחדל של Consent Mode היא "denied" לכל האותות, ונקבעת בראש `index.html`. התג נטען רק מ-`AnalyticsTracker`, ולא נטען בכלל באזורי הצוות ובעמודי המסמכים.

## הגדרה (משתני סביבה בזמן build)
| משתנה | דוגמה | מה זה |
|---|---|---|
| `VITE_GA4_ID` | `G-XXXXXXX` | מזהה מדידה של GA4 |
| `VITE_GOOGLE_ADS_ID` | `AW-123456789` | מזהה חשבון Google Ads |
| `VITE_GOOGLE_ADS_LEAD_LABEL` | `AbCdEf123` | תווית המרה לליד (לא חובה) |
| `VITE_GOOGLE_ADS_PURCHASE_LABEL` | `XyZ987` | תווית המרה לתשלום (לא חובה) |

ב-Lovable: הגדרות הפרויקט ← Environment variables, ואז פרסום מחדש.

## האירועים
| אירוע | מתי |
|---|---|
| `quick_check_start` | בחירת מטרה בשאלה הראשונה בבדיקה המהירה |
| `quick_check_result` | הצגת התוצאה |
| `generate_lead` | שמירת התוצאה עם שם, טלפון והסכמה (+ המרת ליד ב-Ads) |
| `case_opened` | פתיחת תיק חדש |
| `docs_complete` | כל מסמכי החובה נבדקו (פעם אחת לתיק בדפדפן) |
| `payment_confirmed` | המסד אישר את התשלום, בחזרה מהתשלום, פעם אחת לתיק (+ המרת רכישה ב-Ads, ערך 3,450 ILS) |

השדות היחידים שנשלחים: `goal` (first / upgrade / refi) ו-`case_type` (new / refi).
לא נשלחים שם, טלפון, מייל, מספר זהות, סכומים מהשאלון או מספר תיק. כתובת העמוד נשלחת בלי פרמטרים ובלי מזהים.
אין מדידה ב-`/admin`, `/team`, `/advisor` ובעמודי מסמכים.

## לבדוק ב-GA4 אחרי ההגדרה
- לכבות ב-GA4 את Enhanced measurement ← Form interactions, כדי שלא ייאספו פרטי טפסים.
- לסמן את `generate_lead` ו-`payment_confirmed` כאירועים מרכזיים (Key events).
