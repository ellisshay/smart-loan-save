# מדידה: Google Tag Manager (ובתוכו GA4 ו-Google Ads)

## איך זה עובד בקוד
- הקונטיינר `GTM-5PLL8ZGX` מוגדר ב-`src/lib/analytics.ts` (`GTM_CONTAINER_ID`). משתנה הסביבה `VITE_GTM_ID` גובר עליו, וערך ריק מכבה את המדידה.
- `index.html` לא טוען את GTM. הוא רק קובע ב-Consent Mode ברירת מחדל "denied" לכל האותות, ומחיל בחירה שנשמרה קודם.
- `AnalyticsTracker` טוען את GTM רק אחרי שהגולש אישר בחלון העוגיות (`CookieConsent`, `src/lib/consent.ts`) לפחות אחת מהמטרות:
  - **מדידה (`analytics`):** מפעילה את `analytics_storage`.
  - **פרסום (`advertising`):** מפעילה את `ad_storage`, `ad_user_data` ו-`ad_personalization`.
- GTM לא נטען באזורי הצוות (`/admin`, `/team`, `/advisor`) ובעמודי מסמכים. אם הוא כבר נטען, לא נשלחים ממנו אירועים בעמודים האלה.
- **ביטול מטרה שהייתה מאושרת:** מוחק את עוגיות Google (`_ga*`, `_gcl_*`) וטוען את העמוד מחדש, כי אי אפשר לפרוק קונטיינר. אחרי הטעינה GTM עולה רק אם נשארה מטרה מאושרת.
- אין iframe של `noscript`: בלי JavaScript אי אפשר לשאול על הסכמה, ולכן אין מדידה.

## מה נכנס ל-dataLayer
| אירוע | מתי | שדות |
|---|---|---|
| `page_view` | כל מעבר עמוד (לא בעמודי צוות ומסמכים) | `page_location`, `page_path`, `page_title` (מנוקים) |
| `quick_check_start` | בחירת מטרה בשאלה הראשונה בבדיקה המהירה | `goal` |
| `quick_check_result` | הצגת התוצאה | `goal` |
| `generate_lead` | שמירת התוצאה עם שם, טלפון והסכמה | `goal` |
| `case_opened` | פתיחת תיק חדש | `case_type` |
| `docs_complete` | כל מסמכי החובה נבדקו (פעם אחת לתיק בדפדפן) | `case_type` |
| `payment_confirmed` | המסד אישר את התשלום, בחזרה מהתשלום, פעם אחת לתיק | `case_type`, `value` = 3450, `currency` = ILS |

לכל אירוע מצורפים גם `page_location`, `page_path` ו-`page_title`, מנוקים מפרמטרים וממזהים.
לא נשלחים שם, טלפון, מייל, מספר זהות, סכומים מהשאלון או מספר תיק.

## חובה להגדיר בתוך הקונטיינר
הקוד לא רואה את התגים שבתוך GTM. אלה ההגדרות שבלעדיהן המדיניות באתר לא תתאר נכון את מה שקורה:
1. **טריגרים:** להשתמש רק באירועים המותאמים שבטבלה, למשל Custom Event בשם `page_view`. לא להשתמש ב-All Pages, ב-History Change או ב-Form Submission, כי הם ירוצו גם בעמודי צוות ויאספו טפסים.
2. **GA4:**
   - **תג Google (Configuration):**
     - `send_page_view` = false.
     - `page_location` = משתנה Data Layer `page_location`.
     - `page_title` = משתנה Data Layer `page_title`.
   - **תגי אירוע GA4:** תג לכל אירוע בטבלה, עם אותם שני משתנים.
   - **Google Signals:** כבוי.
   - **Enhanced measurement:** לכבות לפחות את Form interactions.
3. **Google Ads:** תגי המרה רק על `generate_lead` ו-`payment_confirmed`. בתשלום הערך הוא `value`/`currency`. בלי Remarketing ובלי Enhanced conversions (user-provided data).
4. **הסכמה:** בכל תג, ב-Consent Settings → Require additional consent:
   - **GA4:** `analytics_storage`.
   - **Google Ads:** `ad_storage`.
   - **תג שאינו של Google** (למשל פיקסל של פלטפורמה אחרת): מטרת ההסכמה המתאימה, ורק אחרי עדכון מדיניות העוגיות.
5. **בדיקה:** לבדוק ב-Preview של GTM:
   - בלי אישור לא נטען כלום.
   - "מדידה" בלבד מפעיל רק את GA4.
   - "פרסום" בלבד מפעיל רק את Ads.
