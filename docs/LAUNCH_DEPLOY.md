# החלת מיגרציית ההשקה: תוכנית עבודה

הקובץ: `supabase/migrations/20261224120000_launch_payments_reminders_sla.sql`.

כל שלב מתבצע רק באישור מפורש של הבעלים. בשום שלב **אין חיוב אמיתי, אין הפעלת תזכורות ללקוחות ואין הודעה ללקוח אמיתי**. ההפעלה של כל אחד מאלה היא החלטה נפרדת, אחרי שהתוכנית הזאת הושלמה.

## 1. המצב בחי (29.12.2026)
שאילתת הקריאה שהבעלים הריץ דרך Lovable החזירה:

| בדיקה | בחי |
|---|---|
| `payment_attempts`, `quick_result_requests`, `balance_report_analyses` | לא קיימות |
| `case_reminders`, `reminder_optouts` | לא קיימות |
| `payment_attempts.amount`, `failure_code`, `page_url`, `cases.intake_completed_at` | לא קיימות |

המשמעות:
* מיגרציית ההשקה לא הוחלה.
* גם שלושת הקבצים מ-18.11 (`20261118120000`, `20261118123000`, `20261118150000`) לא הוחלו אף פעם. **אין להחיל אותם בנפרד.** מיגרציית ההשקה כוללת אותם, וכך כתוב בראשה.
* האתר החי (קומיט `ad4b294`) עובד בלי הטבלאות האלה. הקוד בודק אם הן קיימות: טופס התשלום עובד כמו לפני ההגנה מחיוב כפול, התראת "תיק מוכן" מדולגת, ותזכורות התשלום לא פעילות.

## 2. מה המיגרציה משנה
| שינוי | השפעה |
|---|---|
| טבלת ניסיונות תשלום, עם אינדקס שמאפשר טופס פתוח אחד לתיק | הגנה מחיוב כפול. לא מחייבת ולא פותחת טופס בעצמה |
| טבלאות לתוצאת הבדיקה המהירה ולניתוח דוח יתרות | נשארות ריקות עד שמשתמש ישתמש בהן |
| טבלאות תזכורות והסרה מתזכורות, והעמודה `cases.intake_completed_at` | התנאי הטכני לתזכורות תשלום. **ההפעלה בפועל נשארת כבויה** (סעיף 3) |
| כלל 72 השעות: רק מסמך שאושר נחשב מוכן, לא מסמך שנמצא בבדיקה | מחליפה את הכלל של `drizzle 0015` |
| רישום תשלום ידני מחייב אסמכתה, ונוספה פעולה לשחרור טופס תשלום תקוע | שינוי בכללי התשלום במסך המנהל |
| הסרת התזמון `send-nudges-every-30min` | תזכורות הוואטסאפ המדומות כבר לא רצות |

המיגרציה לא משנה ולא מוחקת אף שורה קיימת. אפשר להריץ אותה יותר מפעם אחת. תיקים שהוגשו לפניה מקבלים `intake_completed_at` ריק, ולכן לא יקבלו תזכורת תשלום לעולם.

## 3. חסם שנמצא: תזכורות התשלום נדלקות עם המיגרציה
התזמון `send-reminders-every-3h` כבר רץ בחי. היום הוא שולח רק את התזכורת הקיימת על שאלון שלא הושלם (48 שעות), ומדלג על תזכורות התשלום כי הטבלאות חסרות. **מהרגע שהמיגרציה מוחלת, כל לקוח חדש שישלים שאלון ולא ישלם יקבל מייל אחרי 24 שעות, 72 שעות ו-7 ימים.**

**התיקון (ב-PR הזה):** תזכורות התשלום כבויות עד שהבעלים מגדיר את הסוד `PAYMENT_REMINDERS_ENABLED` לערך `true` בדיוק. בלי הסוד, הפונקציה לא קוראת אף תיק לא משולם ומחזירה `switched_off`.

**תנאי:** הקוד הזה צריך להיות מפורסם בחי **לפני** המיגרציה.

התזכורת הקיימת על שאלון שלא הושלם לא השתנתה, והיא ממשיכה לפעול כמו היום. אם צריך לעצור גם אותה, זו החלטה נפרדת של הבעלים.

## 4. בדיקת תלויות
המיגרציה תלויה ב-`drizzle 0015`: הפונקציות `required_mortgage_doc_types` ו-`check_sla_start`. היא לא נוגעת ב-`0016`, ב-`0017`, ב-`0018` או באימות הדו שלבי, ולא אמורה לשנות אותם. השאילתה בשלב ב׳ בודקת את שני הדברים.

**נבדק מקומית ב-29.12** על Postgres של Supabase (`17.6.1.002`). הסכמות `auth` ו-`storage` נבנו על ידי GoTrue ו-storage-api עצמם. הנתונים סינתטיים בלבד, ולא הייתה גישה לפרויקט החי.
* **מצב פתיחה כמו בחי:** כל הקבצים לפי סדר הבנייה, ואחריהם `staff_require_aal2`. בלי שלוש הטבלאות של 18.11 ובלי מיגרציית ההשקה. הבדיקה של סעיף 1 החזירה את אותן חמש תוצאות `false`.
* **מיגרציית ההשקה בטרנזקציה אחת:** עברה, וחמש הטבלאות נוצרו.
* **`check-setup.sql`:** 16 בדיקות עברו. מסמך במצב `review` לא מתחיל את 72 השעות. מסמך מאושר מתחיל אותן רק עם תשלום ושאלון מלא.
* **קובץ החזרה שנוצר מהמצב הקודם:** רץ בהצלחה. כל הפונקציות והטריגרים שהמיגרציה נוגעת בהם חזרו להגדרה המדויקת שלפניה, לפי השוואת חתימות md5.
* **החלה חוזרת אחרי החזרה, ושוב פעם נוספת ברצף:** עברה. התוצאה זהה להחלה הראשונה, ו-16 הבדיקות עברו.

**לא נבדק:** מסד החי עצמו, וההבדלים בינו לבין הקבצים. לכן שלב ב׳ עוצר את התהליך אם משהו לא צפוי.

## 5. סדר הביצוע
### א. לפני: פרסום הקוד (בלי מיגרציה)
1. למזג את ה-PR הזה ולפרסם את האתר. הפונקציה `send-reminders` מתעדכנת יחד איתו.
2. לוודא ב-Lovable (Secrets) שהסוד `PAYMENT_REMINDERS_ENABLED` **לא מוגדר**.
3. אחרי הריצה הבאה של התזמון (עד 3 שעות): ביומן של `send-reminders` מופיע `"payment":{"active":false,"reason":"switched_off"`. בלי זה לא ממשיכים.

### ב. גיבוי ובדיקה (קריאה בלבד)
4. **גיבוי:** More → Database → Manage → Settings → Export data. לשמור את הקובץ עם התאריך.
5. **מצב התלויות.** להריץ ולשמור את הפלט. **צפוי:** כל העמודות `true`, ובשורת המשימות רק `send-reminders-every-3h` ו-`send-nudges-every-30min`. אם התוצאה שונה, עוצרים.
   ```sql
   select
     to_regprocedure('public.required_mortgage_doc_types(public.case_type,jsonb)') is not null as m0015_applied,
     (select prosrc ilike '%''review''%' from pg_proc
       where oid = to_regprocedure('public.required_mortgage_docs_ready(uuid,public.case_type,jsonb)')) as review_still_counts,
     exists (select 1 from pg_policies where policyname = 'Assigned case staff can view case docs') as m0016_applied,
     (select file_size_limit from storage.buckets where id = 'case-documents') = 15728640 as m0017_applied,
     to_regprocedure('public.retention_report(timestamptz)') is not null as m0018_applied,
     to_regprocedure('public.staff_session_verified()') is not null as aal2_applied,
     to_regclass('public.case_reminders') is null as launch_not_applied_yet,
     (select string_agg(jobname || ':' || active, ', ' order by jobname) from cron.job) as scheduled_jobs;
   ```
6. **תמונת נתונים להשוואה.** להריץ ולשמור:
   ```sql
   select count(*) as cases,
          count(*) filter (where payment_succeeded) as paid,
          count(*) filter (where intake_complete) as intake_complete,
          count(*) filter (where sla_started_at is not null) as sla_started,
          md5(string_agg(id::text || status::text || payment_succeeded::text || coalesce(sla_due_at::text, ''), ',' order by id)) as fingerprint
   from public.cases;
   ```
7. **קובץ חזרה.** להריץ את `drizzle/manual/launch_rollback_snapshot.sql`, שהוא קריאה בלבד, ולשמור את הפלט לפי סדר העמודה `step` כקובץ `launch_rollback_<תאריך>.sql`. הקובץ מכיל את ההגדרות הנוכחיות של כל פונקציה וטריגר שהמיגרציה מחליפה, ומוחק את מה שהיא מוסיפה.

### ג. המיגרציה
8. להריץ ב-SQL Editor את הקובץ **בלבד**: `BEGIN;` בשורה הראשונה, אחריו תוכן הקובץ, ו-`COMMIT;` בשורה האחרונה. אם מתקבלת שגיאה, שום דבר לא נשמר. עוצרים ושולחים את השגיאה.
9. לבקש מ-Lovable להוסיף לגיט קובץ marker, כמו שנעשה במארזים, כדי שיהיה תיעוד שהמיגרציה הוחלה.

### ד. בדיקות מיד אחרי (קריאה בלבד)
10. **צפוי:** כל העמודות `true`.
    ```sql
    select
      (select prosrc not ilike '%''review''%' from pg_proc
        where oid = to_regprocedure('public.required_mortgage_docs_ready(uuid,public.case_type,jsonb)')) as only_verified_counts,
      exists (select 1 from pg_trigger where tgname = 'trg_recheck_case_after_document_change') as recheck_trigger,
      exists (select 1 from pg_trigger where tgname = 'trg_stamp_intake_completed') as stamp_trigger,
      to_regclass('public.payment_attempts') is not null and to_regclass('public.case_reminders') is not null
        and to_regclass('public.reminder_optouts') is not null and to_regclass('public.quick_result_requests') is not null
        and to_regclass('public.balance_report_analyses') is not null as new_tables,
      (select count(*) from public.case_reminders) = 0 and (select count(*) from public.payment_attempts) = 0 as new_tables_empty,
      not exists (select 1 from cron.job where jobname = 'send-nudges-every-30min') as nudges_job_removed,
      exists (select 1 from pg_policies where policyname = 'Assigned case staff can view case docs') as m0016_kept,
      (select file_size_limit from storage.buckets where id = 'case-documents') = 15728640 as m0017_kept,
      to_regprocedure('public.staff_session_verified()') is not null as aal2_kept;
    ```
11. להריץ שוב את השאילתה של שלב 6. **צפוי:** בדיוק אותו פלט, כולל `fingerprint`. כך מוודאים שאף תיק לא השתנה.

### ה. פרסום ובדיקות באתר, בלי חיוב ובלי הודעות
12. לפרסם את האתר מ-main, **מיד אחרי שלב 10.** עד הפרסום, הכפתור הישן "אישור תשלום ללא חיוב" באתר החי יחזיר שגיאה. זה מכוון, כי הכפתור הזה לא שומר אסמכתה.
13. בדיקות בחשבון המנהל, במחשב ובטלפון:
    * מסכי התשלומים, התזכורות והתיקים נפתחים בלי שגיאה.
    * רישום תשלום ידני בתיק בדיקה בלי אסמכתה **נדחה**. את המקרה עם אסמכתה לא בודקים בחי, כי הוא מסמן תיק כשולם.
14. **אחרי 24 שעות:**
    * ב-`case_reminders` אין שורות מסוג `payment_*`.
    * ביומן של `send-reminders` מופיע `switched_off`.
    * לא נשלח מייל ללקוח בעקבות המיגרציה.

### ו. לא חלק מהתוכנית הזאת. כל אחד מהם הוא החלטה נפרדת של הבעלים
* הפעלת תזכורות התשלום: הגדרת `PAYMENT_REMINDERS_ENABLED=true`.
* בדיקת תשלום אמיתית בקרדקום וביטול העסקה.
* נוסח הגילוי ב-[#105](https://github.com/ellisshay/smart-loan-save/pull/105).
* רשומות ה-DNS של `notify.easymorte.co.il`.
* התגים במכולת GTM.

התראת "תיק מוכן לטיפול" נשלחת רק לתיבת המנהל ולא ללקוח. היא תתחיל לפעול אחרי המיגרציה, אבל רק לתיק שגם שולם, גם השאלון בו הושלם וגם כל מסמכיו אושרו.

## 6. התאוששות
| מה קרה | מה עושים |
|---|---|
| המיגרציה נכשלה באמצע | בגלל `BEGIN`/`COMMIT`, שום דבר לא נשמר. עוצרים ושולחים את השגיאה |
| תקלה בכללים אחרי המיגרציה | להריץ את קובץ החזרה משלב 7. הוא רץ כטרנזקציה אחת ומחזיר את הפונקציות והטריגרים בדיוק למצב שלפני. אחריו להריץ את שלב 5 ולוודא ש-`review_still_counts` חזר להיות `true` |
| תקלה באתר אחרי הפרסום | לשחזר את הגרסה הקודמת מהיסטוריית הגרסאות ב-Lovable ולפרסם אותה. אם קובץ החזרה הורץ, חובה לשחזר גם את האתר: האתר החדש משתמש בפונקציות שהקובץ מוחק |
| הנתונים עצמם נפגעו | לשחזר מהגיבוי של שלב 4 |

**מה קובץ החזרה לא מבטל, בכוונה:**
* הטבלאות החדשות והעמודה `intake_completed_at` נשארות. הקוד מתייחס אליהן כאופציונליות, ומחיקה שלהן תמחק רישומי תשלום.
* התזמון של תזכורות הוואטסאפ המדומות לא חוזר.
* הרשאות ההרצה שהמיגרציה הדקה על פונקציות קיימות נשארות הדוקות.

**`drizzle/manual/launch_rollback.sql` הישן לא מתאים ואין להריץ אותו.** הוא מבטל גם את `0015` עד `0018`, שכבר פעילות בחי.
