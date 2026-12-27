# פריסת ההשקה: סדר ביצוע, בדיקות והתאוששות

כל שלב מתבצע רק באישור מפורש של הבעלים. אין חיוב אמיתי ואין הודעה ללקוח באף שלב מלבד שלב 7.

> **עדיין לא להריץ בייצור.** מיגרציית ההשקה משנה כללי תשלום. היא תרוץ רק אחרי שכל החסמים שבסעיף "לפני שמתחילים" סגורים.

## מצב נוכחי (27.12.2026)
| מה | מצב | מקור |
|---|---|---|
| `drizzle/migrations/0015` | הורץ על החי | דיווח הבעלים. לאמת בשאילתת שלב 2 |
| `0016` ו-`0018` | הורצו על החי | כנ"ל |
| `0017` | הורץ על החי | כנ"ל |
| `drizzle/manual/staff_require_aal2.sql` | הורץ על החי | כנ"ל |
| `supabase/migrations/20261224120000_launch_payments_reminders_sla.sql` | **לא הורץ** | — |
| #102, #103, #104 | מוזגו ל-main | GitHub |
| פרסום האתר מ-main | לא ידוע | אין עדיין הודעת Publish |

הגרסה הקודמת של המסמך הניחה ש-`0015` עד `0018` עדיין לא רצו ושהן ירוצו "אוטומטית" לפני מיגרציית ההשקה. זה כבר לא נכון. **אין להריץ אותן שוב.** הרצה חוזרת של `0015` אחרי מיגרציית ההשקה מחזירה את הכלל הישן, שלפיו מסמך במצב `review` נחשב מאושר.

## לפני שמתחילים: חסמים
1. **בדיקות בסביבה מבודדת:** הקמה מלאה ותוכנית הבדיקה של `docs/TEST_ENVIRONMENT.md` (ב-#106). עד היום נבדק רק על Postgres מקומי.
2. **אימות התלויות על החי:** השאילתה של שלב 2 מחזירה את הערכים הצפויים.
3. **גיבוי עדכני:** שלב 1, ושמירת הפלט של שלב 2.
4. **תוכנית חזרה מתאימה:** ראו "התאוששות". **`drizzle/manual/launch_rollback.sql` לא מתאים כמו שהוא.** צריך החלטה של הבעלים, כי הקובץ נוגע בפונקציית רישום התשלום.

## סדר התלויות
`0015` ← `0016`, `0017`, `0018` ← `staff_require_aal2` ← **מיגרציית ההשקה** ← פרסום האתר.

מיגרציית ההשקה תלויה ב-`0015` (כתוב בראשה `Depends on drizzle 0015`) ומחליפה את הכלל שלו. היא לא נוגעת ב-`has_role`, באימות הדו-שלבי, בהרשאות של `0016` או במגבלות של `0017`.

> **נבדק על Postgres מקומי, באותו סדר שבו החי יקבל את הקבצים** (`0000`–`0018`, אחר כך `staff_require_aal2`, ואז מיגרציית ההשקה):
> - מיגרציית ההשקה רצה פעמיים, כל פעם כטרנזקציה אחת, בלי שגיאה.
> - השאילתות של שלבים 2 ו-4 החזירו את הערכים הצפויים.
> - 16 בדיקות של `scripts/test-env/check-setup.sql` עברו: מסמך ב-`review` לא מתחיל את 72 השעות, ו-`verified` מתחיל אותן רק עם תשלום ושאלון מלא.
>
> **זו לא הרצה על המסד החי.** ההבדלים בין החי לבין הקבצים לא נבדקו.

## סדר הביצוע
1. **גיבוי.** More → Database → Manage → Settings → Export data. לשמור את הקובץ.
2. **אימות המצב (קריאה בלבד).** להריץ ב-SQL Editor ולשמור את הפלט:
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
   **צפוי:** כל העמודות `true`, ובשורת המשימות `send-nudges-every-30min` ו-`send-reminders-every-3h`. אם משהו אחר: עוצרים.
3. **מיגרציית ההשקה בלבד**, כטרנזקציה אחת: `BEGIN;` בשורה הראשונה, תוכן הקובץ `supabase/migrations/20261224120000_launch_payments_reminders_sla.sql`, ו-`COMMIT;` בשורה האחרונה. אם יש שגיאה, שום דבר לא נשמר. לא מריצים לפניה שום קובץ אחר.
4. **בדיקה מיד אחרי (קריאה בלבד):**
   ```sql
   select
     (select prosrc not ilike '%''review''%' from pg_proc
       where oid = to_regprocedure('public.required_mortgage_docs_ready(uuid,public.case_type,jsonb)')) as only_verified_counts,
     exists (select 1 from pg_trigger where tgname = 'trg_recheck_case_after_document_change') as recheck_trigger,
     exists (select 1 from pg_trigger where tgname = 'trg_stamp_intake_completed') as stamp_trigger,
     to_regclass('public.payment_attempts') is not null and to_regclass('public.case_reminders') is not null as new_tables,
     not exists (select 1 from cron.job where jobname = 'send-nudges-every-30min') as nudges_job_removed,
     exists (select 1 from pg_policies where policyname = 'Assigned case staff can view case docs') as m0016_kept,
     (select file_size_limit from storage.buckets where id = 'case-documents') = 15728640 as m0017_kept,
     to_regprocedure('public.staff_session_verified()') is not null as aal2_kept;
   ```
   **צפוי:** כל העמודות `true`.
5. **עוד בדיקות קריאה** (מהגרסה הקודמת של המסמך): התיקים הקיימים נשארו באותו סטטוס, אותו מצב תשלום ואותם מועדים. הטבלאות החדשות ריקות. בדיקת האבטחה של המסד בלי ממצאים חדשים.
6. **פרסום האתר**, מיד אחרי שלב 4. עד הפרסום, הכפתור הישן "אישור תשלום ללא חיוב" באתר החי יחזיר שגיאה. זה בכוונה, כי הוא לא שומר אסמכתה.
7. **בדיקות אחרי הפרסום**, בחשבון המנהל, במחשב ובטלפון:
   - "שכחתי סיסמה" במסך הכניסה, עד קבלת המייל ובחירת סיסמה חדשה.
   - תיק בדיקה חדש בחשבון של הבעלים: מילוי, העלאת מסמכים ותשלום אחד בכרטיס של הבעלים. לוודא:
     - התיק מסומן כשולם.
     - נרשם ניסיון תשלום אחד במצב "שולם".
     - לחיצה נוספת על תשלום לא פותחת טופס.
     - חלון 72 השעות לא מתחיל כל עוד מסמך במצב `review`.
     - המנהל מקבל מייל "תיק מוכן לטיפול" רק אחרי שכל מסמכי החובה אושרו.

     אחר כך מבטלים את העסקה בקרדקום.
   - רישום תשלום חיצוני בתיק בדיקה: בלי אסמכתה הוא נדחה. עם אסמכתה הוא נרשם ומופיע ביומן הפעולות.
8. **אחרי 24 שעות:** בהיסטוריית התזכורות יש לכל היותר תזכורת אחת לתיק הבדיקה שלא שולם, ואין תזכורות לתיקים הישנים.

## לא חלק מהפריסה הזאת
- תיקון רשומות ה-DNS של `notify.easymorte.co.il` (More → Emails). עד אז מיילי אימות ושחזור סיסמה עלולים לא להגיע.
- הגדרת התגים בתוך מכולת GTM (`docs/ANALYTICS.md`), ובדיקה ב-GTM Preview אחרי הפרסום.
- נוסח הגילוי (#105). בלעדיו ה-build לפרודקשן של #105 נכשל בכוונה.

## התאוששות
- **המיגרציה נכשלה באמצע:** בתוך `BEGIN`/`COMMIT` שום דבר לא נשמר. קוראים את השגיאה ועוצרים.
- **תקלה אחרי המיגרציה:** **לא להריץ את `drizzle/manual/launch_rollback.sql` כמו שהוא.** הוא נכתב כשהנחנו ש-`0015`–`0018` ירוצו יחד עם ההשקה, ולכן הוא מחזיר גם אותן:

  | סעיף בקובץ | מה הוא עושה | מתאים היום? |
  |---|---|---|
  | 1 | מחזיר את חלון 72 השעות לכלל **שלפני `0015`**: מתחיל בתשלום ובשאלון, בלי לבדוק מסמכים | **לא.** מבטל את בדיקת המסמכים שקיימת היום בחי |
  | 2 | מוחק את שני הטריגרים שההשקה הוסיפה | כן |
  | 3 | מחזיר את `admin_mark_payment` הישנה, כולל השיטה `test` ובלי אסמכתה | **החלטה של הבעלים.** זה שינוי תשלום |
  | 4 | מבטל את הרשאות `0016` | **לא.** מסך `/team` צריך אותן |
  | 5 | מבטל את מגבלות ההעלאה של `0017` | **לא** |

  **צריך קובץ חזרה להשקה בלבד, לפני הפריסה:** סעיף 2, החזרת הגדרות הפונקציות של `0015` (`check_sla_start`, `required_mortgage_docs_ready`) בלי לשנות הרשאות, וסעיף 3 רק אם הבעלים יחליט כך. עד שהקובץ הזה ייכתב וייבדק, החזרה היחידה היא שחזור מהגיבוי של שלב 1.
- **תקלה באתר אחרי הפרסום:** שחזור הגרסה הקודמת מהיסטוריית הגרסאות ופרסום מחדש.
- **תקלה בתשלומים:** פעולות השרת חוסמות פתיחת טופס חדש כשמצב תשלום קודם לא ברור. לקוח שנחסם רואה הודעה לפנות אלינו. הבירור נעשה מול קרדקום לפי מספר התיק, ואחריו אפשר לרשום את התשלום כתשלום חיצוני עם אסמכתה.
- **הנתונים עצמם נפגעו:** שחזור מהגיבוי של שלב 1.
