# סביבת בדיקה: פרויקט Supabase נפרד

המטרה: לבדוק את כל המערכת מקצה לקצה עם נתונים מזויפים, בלי שום חיבור למסד החי.
אין בריפו סודות. כל מפתח נכנס רק למשתני סביבה במחשב שלך או להגדרות של פרויקט הבדיקה.

## 1. מה ליצור ולהגדיר ידנית

### 1.1 פרויקט Supabase חדש
1. ב-supabase.com יוצרים פרויקט חדש, למשל `easymorte-test`, ב-**ארגון נפרד** או לפחות בשם ברור. אזור: כמו החי, אם ידוע.
2. שומרים את הסיסמה של המסד **רק אצלך**, במנהל סיסמאות.
3. מ-Project Settings מעתיקים:
   - **Project ref**: 20 תווים.
   - **URL**: ‏`https://<ref>.supabase.co`.
   - **anon / publishable key**: ציבורי, נכנס לקובץ env מקומי.
   - **service_role key**: סודי, נכנס רק למשתנה סביבה בזמן הרצת סקריפט הנתונים.
   - **Connection string** (Database → Connection string → URI): סודי, למשתנה סביבה בלבד.

### 1.2 הרחבות (Database → Extensions)
**לא מפעילים** את `pg_cron` ואת `pg_net`. אם הן כבר פעילות, מכבים אותן.

למה: מיגרציה `0006` יוצרת משימות מתוזמנות שקוראות לכתובת קבועה של הפרויקט **החי**. בלי שתי ההרחבות האלה שום דבר במסד לא יכול לרוץ לפי לוח זמנים או לפתוח חיבור רשת, גם אם ההקמה נעצרת באמצע. הסקריפט מסרב לרוץ אם אחת מהן פעילה.

### 1.3 Auth (Authentication → Providers / Settings)
- **Email**: פעיל.
- **Confirm email**: אפשר להשאיר. סקריפט הנתונים יוצר משתמשים שכבר מאושרים, ולא נשלח מייל.
- **Multi-Factor → TOTP: Enabled.** נדרש לבדיקת 2FA.
- **URL Configuration:**
  - Site URL: `http://localhost:8080`.
  - Redirect URLs: `http://localhost:8080/**`.
- **SMTP:** לא מגדירים. בלי SMTP מותאם, Supabase שולח מיילי אימות רק לחברי הצוות של הפרויקט. הכתובות המזויפות הן `@example.test`, דומיין שמור שלא מקבל דואר.

### 1.4 בניית הסכמה
מהמחשב שלך, ב-PowerShell:

```powershell
$env:TEST_DB_URL = "<connection string של פרויקט הבדיקה>"
```

```powershell
powershell -ExecutionPolicy Bypass -File scripts\test-env\apply-migrations.ps1
```

הסקריפט:
- מסרב לרוץ אם הכתובת היא של הפרויקט החי, או אם יש במסד משתמשים שלא מ-`@example.test`.
- מכין עותקים של כל הקבצים ב-TEMP. בעותקים מוסרות שורות ה-`CREATE EXTENSION` של `pg_cron` ו-`pg_net`, והכתובת של הפרויקט החי מוחלפת בכתובת שלא קיימת (`blocked-live-project.invalid`). הקבצים בריפו לא משתנים. **לפני** שהקובץ הראשון רץ, הסקריפט בודק שבאף עותק לא נשארו שורה כזאת או כתובת של החי.
- מריץ 56 קבצים, בסדר התלויות הזה:
  1. `before-migrations.sql`: מסרב אם `pg_cron` או `pg_net` פעילות, ויוצר במקומן תחליפים שלא מריצים כלום. "משימה מתוזמנת" היא רק שורה, תמיד לא פעילה, ו"קריאת רשת" היא רק שורה ביומן.
  2. 33 קבצי `supabase/migrations`, לפי השם.
  3. `drizzle/migrations` מ-0000 עד 0018.
  4. קבצי `supabase/migrations` שכתוב בראשם `-- Depends on drizzle NNNN`. היום זו רק מיגרציית ההשקה (`20261224120000_launch_payments_reminders_sla.sql`). היא חייבת לבוא **אחרי** `0015`, כי היא מחליפה את הכלל שלו: מסמך במצב `review` לא נחשב מאושר, רק `verified`. זה גם הסדר שבו המסד החי יקבל אותה.
  5. `after-migrations.sql`: מוחק את השורות הלא פעילות ש-`0006` רשמה, ונכשל אם משהו עדיין מצביע על החי, אם נרשמה קריאת רשת או אם הרחבה הופעלה.
- בסוף מריץ את `check-setup.sql` בתוך טרנזקציה שמבוטלת. הוא בודק את התוצאה ולא רק שהקבצים רצו:
  - מסמך ב-`review` לא מתחיל את 72 השעות, בשתי החתימות של הפונקציה ובטריגר, עם חוזה נדרש ובלי חוזה, וגם במחזור.
  - `verified` מתחיל את החלון רק כשגם יש תשלום והשאלון מלא.
  - הנתונים סינתטיים (`@example.test`), ולא נשאר מהם כלום.
- **לא** מריץ את `drizzle/manual/staff_require_aal2.sql`. הוא שייך לבדיקת ה-2FA (סעיף 4).

צריך `psql` מותקן. בלי `psql` אין את ההגנות של הסקריפט, ולכן **לא** מעתיקים קבצים ידנית ל-SQL Editor.

> **נבדק על Postgres מקומי ריק (27.12.2026),** עם תחליף מקומי לסכמות `auth` ו-`storage` של Supabase:
> - **הקמה מלאה:** 56 קבצים, ו-16 מתוך 16 בדיקות של `check-setup.sql` עברו.
> - **בדיקת ביקורת:** הרצה של `0015` אחרי מיגרציית ההשקה (הסדר הישן) גורמת לבדיקה להיכשל, כלומר הבדיקה תופסת את הבעיה.
> - **כשל מוזרק מיד אחרי `0006`, ושוב אחרי `0008`:** הסקריפט נעצר. נשארו 2 שורות לא פעילות עם הכתובת החסומה, אפס משימות פעילות, אפס קריאות רשת, אפס אזכורים של החי, והרחבות לא הופעלו.
> - **סכמת `net` שהסקריפט לא יצר:** הסקריפט מסרב לפני הקובץ הראשון, ולא נוצרת אף טבלה.
>
> **לא נבדק:**
> - פרויקט Supabase אמיתי.
> - הסירוב כשההרחבות עצמן פעילות. ב-Postgres המקומי אין אותן, ולכן נבדק רק הסירוב לסכמה זרה.
> - ההבדל מהמסד החי. אם ב-Lovable נעשו שינויים שלא נכנסו לקבצים, הם לא יהיו בסביבת הבדיקה.

### 1.5 סודות של פונקציות השרת (Edge Functions → Secrets)
| סוד | בסביבת הבדיקה | למה |
|---|---|---|
| `CARDCOM_TERMINAL_NUMBER`, `CARDCOM_API_NAME`, `CARDCOM_API_PASSWORD` | **פרטי מסוף בדיקה מ-Cardcom בלבד** | תשלום במצב בדיקה. לא מסוף אמיתי |
| `LOVABLE_API_KEY` | רשות | בלעדיו סריקת המסמכים וה-AI לא יעבדו, והם יסומנו "לא נבדק" |
| `GOOGLE_MAIL_API_KEY`, `GOOGLE_MAIL_API_KEY_2` | **לא להגדיר** | כדי שלא יישלח שום מייל אמיתי |
| `MAKE_WEBHOOK_URL`, `N8N_WEBHOOK_NUDGE`, `WEBHOOK_URL` | **לא להגדיר** | הם עלולים להפעיל אוטומציות אמיתיות ולכתוב למערכות החיות |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_ANON_KEY` | אוטומטי | Supabase מגדיר אותם לפרויקט עצמו |

### 1.6 פריסת הפונקציות
צריך Supabase CLI ‏(`npm i -g supabase`, ואז `supabase login`).

```powershell
powershell -ExecutionPolicy Bypass -File scripts\test-env\deploy-functions.ps1 -ProjectRef <test-ref>
```

> **אזהרה:** `supabase/config.toml` מצביע על הפרויקט **החי**. אף פעם אין להריץ `supabase functions deploy` או `supabase db push` בלי `--project-ref` של פרויקט הבדיקה, ואין להריץ `supabase link`. הסקריפט מסרב לקבל את ה-ref החי.

### 1.7 קובץ env מקומי
מעתיקים את `.env.testenv.example` ל-`.env.testenv.local` (הקובץ לא נכנס ל-git), וממלאים URL ומפתח ציבורי של פרויקט הבדיקה.

### 1.8 נתונים מזויפים
```powershell
$env:TEST_SUPABASE_URL = "https://<test-ref>.supabase.co"
$env:TEST_SUPABASE_SERVICE_ROLE_KEY = "<service role של פרויקט הבדיקה>"
```

```powershell
npm run seed:test
```

הסקריפט נוצר מחדש בכל הרצה, ואפשר להריץ אותו שוב. הוא יוצר:

| משתמש | תפקיד | תיק |
|---|---|---|
| `admin@example.test` | מנהל | — |
| `advisor1@example.test` | יועצת (`mortgage_advisor`) | משויכת לשני תיקים: עם חוזה ובלי חוזה |
| `advisor2@example.test` | יועץ | משויך לתיק המחזור |
| `client-contract@example.test` | לקוח | משכנתא חדשה, חוזה חתום, טיוטה |
| `client-nocontract@example.test` | לקוחה | משכנתא חדשה, לפני חוזה, טיוטה |
| `client-refi@example.test` | לקוח | מחזור, טיוטה |
| `client-unassigned@example.test` | לקוחה | תיק ששולם ולא משויך לאף יועץ (לבדיקה שלילית) |

- הסיסמאות נוצרות אקראית ונכתבות ל-`test-env-credentials.local` בתיקיית הריפו. הקובץ לא נכנס ל-git.
- הטלפונים מזויפים, מהטווח `05000000xx`.
- הסקריפט מסרב לרוץ על הפרויקט החי, או על פרויקט שיש בו משתמש שלא מ-`@example.test`.

### 1.9 הפעלה
```powershell
npm run dev:test
```

האתר עולה ב-`http://localhost:8080` ומחובר לפרויקט הבדיקה.

---

## 2. מה מונע חיבור למסד החי

| שכבה | מה | נבדק |
|---|---|---|
| האתר המקומי | `src/integrations/supabase/liveGuard.ts`: ב-localhost, ובמצב `testenv` בכל מקום, כתובת של הפרויקט החי מוחלפת בכתובת חסומה (`127.0.0.1:9`), וכל בקשה נכשלת. במצב `testenv` גם כתובת חסרה נחסמת | בדיקות יחידה. הבדיקה גם נכשלת אם Lovable תיצור מחדש את `client.ts` בלי השומר |
| Lovable והאתר החי | לא מושפעים: השומר פועל רק ב-localhost או במצב `testenv` | בדיקת יחידה |
| מסד הבדיקה | `pg_cron` ו-`pg_net` לא מופעלות, ו-`before-migrations.sql` מסרב אם הן פעילות. התחליפים לא מריצים כלום. בעותקים הכתובת של החי מוחלפת בכתובת שלא קיימת. `after-migrations.sql` רק בודק ומנקה, ולכן הגנה לא תלויה בכך שההקמה תגיע עד הסוף | Postgres מקומי: הקמה מלאה, וכשל מוזרק אחרי `0006` ואחרי `0008` (סעיף 1.4) |
| פונקציות השרת | משתמשות ב-`SUPABASE_URL` של הפרויקט שלהן. אין בקוד כתובת קבועה של החי. ה-webhooks מושארים ריקים | חיפוש בקוד |
| סקריפטים | `apply-migrations`, ‏`seed` ו-`deploy-functions` מסרבים לכתובת או ל-ref של החי | בדיקות יחידה |

**שימו לב:** עד היום `npm run dev` רגיל במחשב התחבר למסד החי, דרך `.env` שנמצא בריפו. אחרי השינוי הזה הוא חסום ב-localhost. כדי לעבוד מקומית צריך `npm run dev:test` עם פרויקט הבדיקה.

---

## 3. תוכנית בדיקה מקצה לקצה (אחרי שתאשר שהסביבה מוכנה)
| # | תרחיש | מה נבדק |
|---|---|---|
| 1 | משכנתא עם חוזה (`client-contract`) | שאלון, מסמכי חובה כולל חוזה, תשלום במצב בדיקה, תחילת חלון 72 השעות, יועצת א' רואה, יועץ ב' לא רואה |
| 2 | משכנתא בלי חוזה (`client-nocontract`) | החוזה לא נדרש, וחלון 72 השעות מתחיל בלעדיו |
| 3 | מחזור (`client-refi`) | מסמכי מחזור, יועץ ב' רואה, יועצת א' לא רואה |
| 4 | תשלום במצב בדיקה | טופס Cardcom נטען, תשלום בכרטיס בדיקה, ה-webhook מעדכן `payment_succeeded`, אין חיוב כפול ברענון |
| 5 | הרשאות יועץ | `/team` מציג רק תיקים משויכים. פתיחת מסמך נרשמת ביומן. אחרי הסרת שיוך או תפקיד הגישה נחסמת. התיק הלא משויך לא נראה לאף יועץ |
| 6 | העלאות | PDF, JPG, PNG ו-WEBP עד 15MB עוברים. קובץ HEIC, EXE או מעל 15MB נחסם בדפדפן, וגם בהעלאה ישירה ל-API, עם הודעה בעברית |
| 7 | 2FA | הרשמה ל-TOTP כמנהל וכיועצת, כניסה עם קוד. הרצת `staff_require_aal2.sql` בפרויקט הבדיקה. סשן בלי `aal2` לא רואה נתוני צוות. השחזור עובד. לקוח לא מושפע |
| 8 | נייד | תרחישים 1–3 ברוחב 375px |

בכל תרחיש אדווח: עבר, נכשל (ומה ראיתי) או לא נבדק (ולמה).

---

## 4. מיגרציות: מתי להריץ על החי ואיך לחזור אחורה
| קובץ | PR | מתי להריץ | למה | חזרה אחורה |
|---|---|---|---|---|
| `0015_contract_stage_required_docs` | #102 | **לפני** מיזוג #102 | הקוד הישן לא כותב `contract_stage`, ולכן ההתנהגות שלו לא משתנה. הקוד החדש צריך שהמסד כבר יכיר "לפני חוזה", אחרת חלון 72 השעות לא יתחיל בלי חוזה | `drizzle/rollback/0015_contract_stage_required_docs.down.sql` |
| `0016_advisor_assigned_case_documents` | #103 | **לפני** מיזוג #103 | מוסיף רק הרשאות קריאה ליועץ משויך. בלעדיו, `/team` החדש יציג תיק בלי מסמכים | `drizzle/rollback/0016_….down.sql`. מחזיר גם את פוליסת קבצי המכרז הישנה, כולל הבאג שלה בנתיב לא תקין |
| `0018_retention_report` | #103 | **לפני** מיזוג #103 | פונקציה חדשה בלבד. בלעדיה, כפתור הדוח במסך הפרטיות ייכשל | `drizzle/rollback/0018_retention_report.down.sql` |
| `0017_case_documents_upload_limits` | #103 | **מיד אחרי** ש-#103 עלה לאוויר | הממשק הישן לא בודק סוג קובץ. אם המגבלה תעלה קודם, לקוח עם HEIC יקבל שגיאה כללית במקום הסבר | `drizzle/rollback/0017_….down.sql` |
| `drizzle/manual/staff_require_aal2.sql` | #103 | **אחרון:** אחרי ש-#103 באוויר, TOTP מופעל ב-Auth, **וכל** המנהלים והיועצים נרשמו ונכנסו עם קוד | הרצה מוקדמת נועלת את הצוות מחוץ לנתונים | `drizzle/manual/staff_require_aal2.down.sql` (מיידי). הנוהל ב-`docs/STAFF_MFA.md` |
| #104, #105, וה-PR הזה | — | — | אין מיגרציות | — |
| `supabase/migrations/20261224120000_launch_payments_reminders_sla.sql` (Lovable) | — | **עדיין לא.** רק אחרי הבדיקות בסביבה המבודדת, אימות התלויות וגיבוי | מחליפה את הכלל של `0015`: רק מסמך `verified` נחשב מאושר | **לא** `launch_rollback.sql` כמו שהוא. ההוראות ב-`docs/LAUNCH_DEPLOY.md` (PR #109) |

**מצב החי (27.12.2026, לפי דיווחי הבעלים):** `0015`, ‏`0016`, ‏`0018`, ‏`0017` ו-`staff_require_aal2.sql` הורצו, ו-#102, ‏#103 ו-#104 מוזגו. מיגרציית ההשקה לא הורצה. **אין להריץ את `0015` שוב אחרי מיגרציית ההשקה,** כי זה מחזיר את הכלל שלפיו מסמך ב-`review` נחשב מאושר.

**סדר מומלץ על החי:**
1. `0015`.
2. מיזוג #102.
3. `0016` ו-`0018`.
4. מיזוג #103.
5. `0017`.
6. הרשמת הצוות ל-2FA.
7. `staff_require_aal2.sql`.

**חזרה אחורה:** מריצים את קבצי ה-down **מהחדש לישן**, ו**קודם** מחזירים את הקוד, אם המיגרציה נדרשת לו.

> **בדקתי על Postgres מקומי:**
> - כל המיגרציות, ואחריהן כל קבצי ה-down בסדר הפוך. התוצאה זהה למצב שלפני `0015`: 111 פונקציות, פוליסות ו-buckets הושוו.
> - אחר כך כל המיגרציות שוב, בלי שגיאה.
>
> קבצי ה-down נבנו מהיסטוריית הריפו. **לפני כל הרצה על החי, שמור צילום של המצב החי ("snapshot" למטה), והעדף אותו אם הוא שונה.**

### Snapshot לפני מיגרציה (קריאה בלבד, להריץ על החי ולשמור את הפלט)
```sql
select p.oid::regprocedure, pg_get_functiondef(p.oid) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public' and p.proname in ('check_sla_start','required_mortgage_docs_ready','required_mortgage_doc_types',
   'has_role','is_active_case_staff','try_uuid','customer_document_case_id','tender_document_case_id','retention_report');
select schemaname, tablename, policyname, cmd, roles, qual, with_check from pg_policies
 where policyname in ('tender files staff','Assigned case staff can view case docs','Assigned case staff can read case files');
select id, file_size_limit, allowed_mime_types from storage.buckets where id = 'case-documents';
```
