// Tells the administrator, once per case, that a case is paid, complete and ready for review.
// The claim row in case_reminders (unique per case and kind) is what prevents a second email.
// deno-lint-ignore-file no-explicit-any
import { sendEmail, wrap, esc, ADMIN_EMAIL, SITE_URL } from "./gmail.ts";

export async function notifyAdminIfReady(admin: any, caseId: string): Promise<"sent" | "skipped" | "failed"> {
  try {
    const { data: c } = await admin.from("cases")
      .select("id, case_number, case_type, payment_succeeded, intake_complete, sla_started_at, sla_due_at")
      .eq("id", caseId).maybeSingle();
    if (!c || !c.payment_succeeded || !c.intake_complete || !c.sla_started_at) return "skipped";
    // The database decides readiness, with the same document list the 72-hour window uses.
    const { data: ready, error: readyErr } = await admin.rpc("required_mortgage_docs_ready", { _case_id: caseId });
    if (readyErr || ready !== true) return "skipped";
    const { data: claim, error: claimErr } = await admin.from("case_reminders")
      .insert({ case_id: caseId, kind: "admin_ready", status: "sending" }).select("id").single();
    if (claimErr || !claim) return "skipped"; // already sent, or the table is not there yet
    try {
      const due = c.sla_due_at ? new Date(c.sla_due_at).toLocaleString("he-IL", { timeZone: "Asia/Jerusalem" }) : "";
      await sendEmail(ADMIN_EMAIL, `תיק מוכן לטיפול: ${c.case_number}`, wrap("תיק מוכן לטיפול",
        `<p>התיק <b dir="ltr">${esc(c.case_number)}</b> (${c.case_type === "refi" ? "מחזור משכנתא" : "משכנתא חדשה"}) שולם, השאלון הושלם וכל מסמכי החובה התקבלו ונבדקו.</p>
<p>72 השעות לבדיקת התיק התחילו.${due ? ` מועד היעד: <b>${esc(due)}</b>.` : ""}</p>`,
        "לפתיחת התיק", `${SITE_URL}/admin/cases/${caseId}`));
      await admin.from("case_reminders").update({ status: "sent", sent_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq("id", claim.id);
      return "sent";
    } catch {
      // Release the claim so the scheduled sweep can try again.
      await admin.from("case_reminders").delete().eq("id", claim.id);
      return "failed";
    }
  } catch {
    return "failed";
  }
}
